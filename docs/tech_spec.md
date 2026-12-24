# Deep Weaver — Technical Specification

> Status: Working technical baseline. Based on the established project architecture and reported integration results; exact implementation details must be verified against the repository before production deployment.

## 1. System Overview

Deep Weaver is a full-stack, multi-agent research assistant that discovers web sources, extracts evidence, synthesizes research reports, evaluates their quality and supports contextual follow-up conversations.

- Frontend: React, TypeScript, Vite, Tailwind CSS and Lucide React.
- Backend: Python, FastAPI and Uvicorn.
- Agent composition: LangChain and LangChain Expression Language (LCEL).
- Web search: Tavily.
- Web extraction: BeautifulSoup.
- Persistent storage: Turso (libSQL).
- Communication: REST APIs and Server-Sent Events (SSE).
- Target hosting: Vercel for the frontend and Render for the backend.

## 2. System Architecture

```mermaid
flowchart TD
    U[User] --> F[React / Vite Workspace]
    F <-->|REST and SSE| B[FastAPI Backend]
    B --> O[Research Orchestration]
    O --> S[Search Agent]
    S --> R[Reader Agent]
    R --> W[Writer Agent]
    W --> C[Critic Agent]
    S --> T[Tavily]
    R --> H[Web Sources / BeautifulSoup]
    B --> M[Conversation Memory and Context]
    B --> Q[Scoped Q&A]
    B --> E[Report Export]
    B --> D[(Turso / libSQL)]
    M --> D
    Q --> D
    O --> D
```

The diagram represents logical responsibilities, not a verified module-level call graph. Existing agent orchestration remains the authoritative implementation.

## 3. Research Pipeline

| Agent | Input | Responsibility | Logical output |
| --- | --- | --- | --- |
| Search | Research topic and applicable context | Discover relevant web sources using Tavily | Source candidates |
| Reader | Discovered sources | Retrieve and extract meaningful content | Extracted evidence |
| Writer | Research context and evidence | Synthesize a structured report | Research report |
| Critic | Generated report and available evidence | Evaluate quality and provide feedback | Score and critique |

- Agent inputs and outputs are coordinated through the existing LCEL pipeline and shared research context.
- Research execution must preserve source provenance and report associations where supported by the current implementation.
- Critic scores are model-generated quality assessments, not independent guarantees of factual accuracy.
- Model identifiers, prompts, token budgets, retry policies and exact agent execution order must be verified against the source configuration.

## 4. Backend Architecture

The backend exposes application services through FastAPI. The established logical layers are API routes, schemas, services, repositories and the existing research pipeline.

| Component | Responsibility |
| --- | --- |
| Conversation service | Conversation lifecycle and orchestration |
| Conversation repository | Conversation persistence |
| Message repository | Message persistence and retrieval |
| Research service | Research execution coordination |
| Research repository | Research-run persistence |
| Memory service | Conversation history selection and context limits |
| Context adapter | Adapt stored context for downstream processing |
| Export service | Markdown, DOCX and plain-text report exports |
| Schemas | Request and response validation |

Exact module paths and signatures are intentionally not asserted without repository inspection.

## 5. API and Streaming Contracts

Known endpoint paths:

| Endpoint | Purpose |
| --- | --- |
| `GET /api/health` | Backend health and available database status |
| `GET /api/conversations` | Retrieve conversations subject to applicable access controls |

Additional capabilities include conversation creation, rename, archive and deletion, message history, research execution, scoped Q&A, memory configuration and report export. Obtain their exact routes, methods, payloads and status codes from the running application's OpenAPI schema and source. Do not invent endpoint paths.

- REST handles ordinary request-response operations.
- SSE delivers supported research progress events over a streaming HTTP connection.
- Preserve existing event names, payloads and completion/error semantics.
- Production streaming must be verified for buffering, disconnects, timeout behavior and duplicate execution risks.
- Frontend errors must distinguish unavailable backend, invalid requests and failed research execution.

## 6. Persistence and Data Model

Turso provides remote libSQL storage. Established logical tables are:

| Table | Responsibility |
| --- | --- |
| `conversations` | Conversation identity and associated metadata |
| `messages` | Persisted conversation messages |
| `research_runs` | Research execution records and associated artifacts |

Conceptual relationships: one conversation may contain multiple messages and multiple research runs. Exact columns, constraints, indexes, deletion behavior and artifact storage must be verified against the actual schema.

Database credentials must remain server-side. Preserve existing records and migrations during deployment and frontend changes.

## 7. Conversational Memory and Scoped Q&A

- Memory is scoped to the active conversation, not shared indiscriminately across threads.
- Established configuration baseline: `memory_enabled=true`, `memory_window=5`, scope `thread`, `summarize_history=false`.
- Respect configured context limits and memory enable/disable behavior.
- Scoped Q&A uses the selected research report and its associated evidence/context rather than automatically initiating a new full research run.
- Preserve conversation isolation and report selection when changing frontend state.
- Exact truncation rules, retrieval behavior and configuration persistence must follow the implementation.

## 8. Frontend Architecture

The Vite workspace provides dashboard, research chat, knowledge base, evidence inspection, retrieval logs and conversation navigation.

- Dashboard: live conversation and research metrics, research entry point and backend health.
- Research Chat: research queries, reports, follow-up questions and supported streaming updates.
- Evidence Inspector: source evidence, citations and critic feedback.
- Conversation management: create, rename, archive and delete through existing API contracts.
- Appearance: independent Light/Dark/System mode and accent-color preferences.
- Critic score styling: red below 5, yellow from 5 to below 8, sea blue from 8 to below 10, green at 10; invalid scores neutral.
- Use custom application modals for rename and delete, with accessible focus and error handling.

Recent UI requirements should be checked against the current branch before marking them implemented. Frontend changes must not alter `backend/src/` without explicit approval.

## 9. Configuration and Deployment

| Layer | Development | Production target |
| --- | --- | --- |
| Frontend | Vite, typically `127.0.0.1:5173` | Vercel, static `dist` build |
| Backend | Uvicorn, port matching the Vite proxy | Render native Python web service |
| Database | Configured Turso instance | Turso |

Development proxy logs previously showed port 8000, while an earlier backend setup used 8010. Verify the actual configured listener and proxy target; do not assume either is canonical.

Render build command pattern (from the directory containing the requirements file):

```bash
pip install -r requirements.txt
```

Render start command pattern (replace the placeholder with the verified ASGI import path):

```bash
python -m uvicorn <actual_module>:app --host 0.0.0.0 --port "$PORT"
```

Vercel frontend build:

```bash
npm ci
npm run build
```

Use the frontend root and `dist` output directory. Configure the production API origin or supported proxy routing, SPA fallback if needed, and explicit CORS origins for direct cross-origin requests. Verify SSE on the chosen production request path. A Dockerfile is not required unless native runtime dependencies prove insufficient.

Keep database credentials, LLM credentials and Tavily credentials in backend environment variables. Only public configuration may be exposed through Vite client variables. Verify actual variable names against existing configuration; never commit secrets.

## 10. Security and Reliability Requirements

- Validate request payloads and enforce applicable conversation access controls server-side.
- Do not treat conversation isolation as proof of user authentication or authorization.
- Treat retrieved webpages as untrusted content; prevent them from overriding agent instructions.
- Restrict unsafe URL schemes and private-network targets during web retrieval; enforce bounded fetch time and response size.
- Apply appropriate rate limits, resource budgets and research execution timeouts.
- Avoid logging credentials, sensitive conversation content or raw secrets.
- Sanitize rendered research content and handle unsafe external links.
- Preserve data on failed requests and prevent duplicate destructive submissions.

These are production requirements, not assertions that every control is already implemented.

## 11. Performance and Observability

- Measure workspace initialization and individual API latency before optimizing.
- Render the workspace shell without waiting for unrelated secondary data.
- Parallelize independent requests, deduplicate fetches and preserve correct cache invalidation.
- Track research-run duration, agent-stage failures, database errors and SSE disconnects where instrumentation permits.
- Distinguish Render cold starts from application latency.
- Treat a 1–2 second usable-workspace target under warm conditions as aspirational until measured.

## 12. Verification and Acceptance

Previously reported development checks include API integration tests, memory tests M01–M05, scoped Q&A tests Q01–Q09 and successful frontend integration testing. These results are historical, not a fresh verification of the current branch.

Before release:

- Verify frontend lint, build and existing automated tests.
- Verify direct backend health and frontend-to-backend connectivity.
- Verify conversation lifecycle, persistence and isolation.
- Verify research execution, evidence, critic feedback and scoped Q&A.
- Verify SSE completion and failure behavior in production.
- Verify report exports and appearance modes.
- Verify production configuration, CORS, access controls and secret handling.
- Record actual pass/fail results and unresolved blockers.

## 13. Technical Boundaries and Open Items

- Preserve the established research pipeline during UI-only development.
- Confirm exact dependency versions from requirements and lockfiles.
- Confirm ASGI entry point, environment variable names, API schemas and database schema.
- Confirm authentication model, authorization enforcement and production security controls.
- Confirm production deployment, streaming compatibility and measured performance.
- Update this specification when verified implementation or architectural decisions change.

`project_desc.md` remains the project overview; this document is its technical companion and does not replace it.
