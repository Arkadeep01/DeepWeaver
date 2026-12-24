# DeepWeaver: Workspace Initialization Latency & Backend Improvement Report

## 1. Scope and Constraints

- Frontend and backend code were inspected read-only; **nothing inside `backend/src/` was modified** (no backend source files were modified at all).
- Measurements were taken against the live local stack: Vite dev server (`127.0.0.1:5173`), FastAPI backend (`127.0.0.1:8000`), remote Turso/libSQL database, with 3 active conversations and 1 selected thread containing 4 messages / 2 assistant research runs.

---

## 2. Existing Code and Concepts

### 2.1 Frontend workspace initialization

| File | Concept |
|---|---|
| `frontend/src/App.tsx` | App shell, view routing (`ViewId`), `data-theme` / `data-appearance` on `<html>`, navbar `ThemeSwitcher` / `AppearanceSwitcher`, `useWorkspace(api)` hook, lazy-loaded inactive views, header sync indicator |
| `frontend/src/hooks/useWorkspace.ts` | Central workspace state (`conversations`, `thread`, `busy`, `error`, `health`, `preview`, `pending`), `execute()` controller for cancellation/401-403 handling, `refreshState()` initial load, `select`, `create`, `change`, `memory`, `clear`, `remove`, `perform`, `send`, `retryPending`, `download` |
| `frontend/src/lib/apiClient.ts` | `DeepWeaverApi` typed wrapper (`Authorization: Bearer`, `cache: 'no-store'`, `credentials: 'omit'`, `redirect: 'error'`), `collectPages()` pagination helper, `threadCore()`, `threadRuns()`, `thread()` |
| `frontend/src/lib/sseClient.ts` | SSE parsing for report-scoped Q&A streaming |
| `frontend/src/components/WorkspaceUi.tsx` | Shared primitives (`panel`, `action`, `secondary`, `field`, `SectionTitle`, `Empty`, `Status`, `Markdown`, `When`, `Skeleton`), `CriticScore` |
| `frontend/src/components/Sidebar.tsx` | Navigation, conversation memory controls, conversation history, appearance switcher |
| `frontend/src/components/DashboardView.tsx`, `ResearchChatView.tsx`, `KnowledgeBaseView.tsx`, `ChunkInspectorView.tsx`, `RetrievalLogsView.tsx` | Workspace sections; Dashboard shows `health.api` / `health.db` ("Backend status") and run artifacts |

Original initialization chain (`useWorkspace.refreshState`):

```
health  ->  health/db  ->  list(false) + list(true)  ->  get(id) + messages(id)
        ->  research-runs per assistant message (batches of 5)
```

`busy` stayed `true` for the entire chain, so `App.tsx` displayed `"Loading backend workspace…"` until every request — including health checks and all research artifacts — completed.

### 2.2 Backend architecture

| Layer | Files | Concept |
|---|---|---|
| Routes | `backend/routes/conversations.py`, `backend/routes/messages.py` | FastAPI routers, synchronous route functions (blocking DB calls run off the event loop), owner dependency `make_owner_dependency(get_current_user_id)` |
| Services | `backend/services/conversation_service.py`, `message_service.py`, `research_service.py`, `memory_service.py` | Thin pass-through to repositories, orchestration, AI pipeline |
| Repositories | `backend/repositories/conversation_repository.py`, `message_repository.py`, `research_repository.py` | SQL execution via `repository_connection()` |
| DB connection | `backend/database/connection.py` | `get_connection()` calls `libsql.connect(database=TURSO_DATABASE_URL, auth_token=TURSO_AUTH_TOKEN)` — a **remote** libSQL/Turso connection created fresh on every call |

Key repository behavior:

- `repository_connection()` (`conversation_repository.py:56-74`): on **every** repository invocation it opens a new remote connection, then executes `PRAGMA foreign_keys = ON`, `PRAGMA foreign_keys` (verification), `BEGIN` (or `BEGIN IMMEDIATE`), the actual query/queries, `COMMIT`, and `conn.close()`.
- `list_conversations()` (`conversation_repository.py:146-169`): 1 connection + `SELECT COUNT(*)` + `SELECT ... LIMIT/OFFSET`, called once per `archived` flag.
- `list_messages()` (`message_repository.py:48-63`): 1 connection + `require_conversation()` ownership SELECT + `SELECT COUNT(*)` + `SELECT ... messages`.
- `_list_thread_runs()` (`routes/messages.py:69-71`): calls `_get_thread_message()` (separate connection, ownership check) **and then** `research_service.list_research_runs()` → `research_repository.list_research_runs()` (`research_repository.py:66-73`: another connection + `get_message_in_transaction()` + `SELECT ... research_runs`). This is **two independent remote connections plus two repeated ownership checks per assistant message** (N+1 pattern).
- `get_conversation()` (`conversation_repository.py:140-143`): redundant with `ConversationListResponse.items`, which is already the full `ConversationResponse` schema (`backend/schemas/conversation.py:70-89`).

---

## 3. Refined Bottleneck (Backend Root Cause)

The visible symptom — a long `"Loading backend workspace"` state — is **not caused by a single slow query**. It is the multiplication of remote database round-trips:

1. **New remote libSQL connection per repository call**: `backend/database/connection.py:15-30` + `repository_connection()` (`conversation_repository.py:56-74`). Each connection performs a 4-statement handshake (`PRAGMA foreign_keys = ON`, `PRAGMA foreign_keys`, `BEGIN`, `COMMIT`) over the network to Turso before/after the real query.
2. **Redundant ownership/message re-validation**: `require_conversation` and `get_message_in_transaction` repeat on nested calls (`_list_thread_runs`, `list_messages`).
3. **N+1 per-message research-runs endpoint**: `GET /api/conversations/{id}/messages/{mid}/research-runs` must be called once per assistant message, each costing two remote connections. There is no thread-level runs endpoint or `include_runs` option on the messages endpoint.
4. **No health/status endpoint bypass**: `/api/health/db` also opens a full remote connection for `SELECT 1`.
5. **Frontend amplification (already fixed)**: the original hook serialized all of the above into 5 sequential rounds and awaited health + runs before rendering the shell.

### Measured endpoint latencies (live backend, sequential, 3 conversations / 2 assistant runs)

| Endpoint | Latency (sample run) | Remote connections / statements (approx.) |
|---|---|---|
| `GET /api/health` | 175 ms | 0 (in-process) |
| `GET /api/health/db` | 619 ms | 1 connection + 4 handshake + `SELECT 1` |
| `GET /api/conversations?archived=false` | 1,531 ms | 1 connection + 4 handshake + `COUNT` + `SELECT` |
| `GET /api/conversations?archived=true` | 1,449 ms | same |
| `GET /api/conversations/{id}` | 1,117 ms | 1 connection + 4 handshake + ownership `SELECT` + `SELECT` |
| `GET /api/conversations/{id}/messages` | 1,252 ms | 1 connection + 4 handshake + ownership `SELECT` + `COUNT` + `SELECT` |
| `GET /api/.../messages/{mid}/research-runs` (×2) | 2,058 ms / 2,630 ms | 2 connections + 8 handshake + 2 ownership `SELECT` + `SELECT` **each** |
| **Total sequential API chain** | **10,831 ms** | ~30+ remote round-trips |

Note: Turso latency fluctuates (observations across runs: `/api/conversations` 1.08–9.12 s, `/messages` 1.25–4.90 s, `/research-runs` 2.06–4.22 s). The relative pattern — 0.6–2.6 s per endpoint dominated by connection setup, and ~2× cost on per-message runs — is consistent.

### Frontend measurements before / after the targeted frontend optimizations

| Metric | Before | After |
|---|---|---|
| Workspace shell / sidebar / navigation visible | blocked until 10,773 ms | **130–400 ms** |
| `"Loading backend workspace"` / core `busy` cleared | **10,773 ms** | 5,085–7,630 ms (median **~6,371 ms**, **~41% faster**; best **−5,688 ms / −53%**) |
| API rounds on critical path | 5 sequential rounds, 10 requests | 2 rounds (active list → messages); health, archived list, runs moved to background |
| Duplicate `GET /api/conversations/{id}` | 1 unnecessary request | eliminated (reuses list item) |

Frontend changes (already applied): `frontend/src/hooks/useWorkspace.ts`, `frontend/src/lib/apiClient.ts`, `frontend/src/App.tsx`, `frontend/src/components/WorkspaceUi.tsx`, `frontend/src/components/Sidebar.tsx`, `frontend/src/components/DashboardView.tsx`, `frontend/src/components/ResearchChatView.tsx`. Verification: `tsc --noEmit`, 13 unit tests, 2 Playwright e2e tests, and `vite build` pass.

**The remaining ~5–6 s is backend-bound.** The 1–2 s fully-usable target cannot be reached by frontend changes alone while each backend endpoint costs 1–3 s of remote DB round-trips.

---

## 4. Recommended Backend Improvements (Not Applied)

Ordered by impact; all files are references only.

### 4.1 Reuse a single remote connection / pool (highest impact)

`backend/database/connection.py:15-30` and `backend/repositories/conversation_repository.py:56-74`

- `libsql.connect()` is called on **every** repository operation, with a 4-statement PRAGMA/BEGIN/COMMIT handshake over the network each time.
- Maintain one long-lived connection per FastAPI worker (or a thread-safe pool of 2–4 connections), verify `PRAGMA foreign_keys = ON` **once per connection**, and use read-only transactions only where needed (reads do not require `BEGIN`/`COMMIT` on libSQL).
- Expected effect: collapse ~5 network statements per repository call to 1 actual query; per-endpoint latency should drop from 1–3 s toward ~200–500 ms.

### 4.2 Add a workspace bootstrap endpoint (highest architectural impact)

`backend/routes/conversations.py` / `backend/main.py`

- Add e.g. `GET /api/workspace/bootstrap` returning in **one request**: service/db health, active + archived conversations (single query with both flags or `archived IS NULL` semantics), selected conversation, its messages, and all related research runs (single `WHERE message_id IN (...)` query).
- Preserves the existing endpoints for CRUD, mutations, exports, and e2e contracts; the frontend can adopt the bootstrap call as an optional fast path with graceful fallback.
- Expected effect: initial workspace data in **one** remote round-trip instead of 8–10 endpoint calls.

### 4.3 Provide a thread-level runs query / `include_runs` on messages

`backend/routes/messages.py:89-98`, `:167-173`; `backend/repositories/research_repository.py:66-73`

- Add `GET /api/conversations/{id}/research-runs` (all runs for the conversation, filtered by `conversation_id` index) or `?include_runs=true` on `GET /api/conversations/{id}/messages` returning a joined/paired run list.
- Eliminates the N+1 per-assistant-message loop and the duplicate `_get_thread_message` + `get_message_in_transaction` ownership checks.
- Expected effect: research-runs loading drops from N × 2 remote connections to 1 query.

### 4.4 Trim redundant ownership and count queries

`backend/repositories/message_repository.py:48-63`, `backend/routes/messages.py:69-71`

- `list_messages` runs `require_conversation` + `COUNT(*)` + page `SELECT`; `COUNT(*)` can be derived from the page result or cached when `total` is not required by the caller.
- `_list_thread_runs` checks message ownership twice (`_get_thread_message` then `get_message_in_transaction`) plus `research_repository` does a third lookup; one ownership check within one transaction suffices.

### 4.5 Lightweight health check

`backend/routes/` health handler for `/api/health/db`

- Avoid a full `repository_connection()` handshake for `SELECT 1`; use the pooled connection with a single `SELECT 1`.

---

## 5. Expected Combined Outcome

With 4.1 (connection reuse) + 4.2 (bootstrap endpoint) or 4.3 (thread-level runs), the backend can serve the complete initial workspace payload in **well under 1 second** under normal Turso conditions, making the frontend's immediately-rendered shell (130–400 ms) and background revalidation strategy achieve the 1–2 s fully-usable target without changing any existing API contracts, auth, memory, history, scoped Q&A, or SSE streaming behavior.
