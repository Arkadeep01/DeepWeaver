# DeepWeaver reusable backend test suite

Extract the ZIP into the **Deep Weaver project root** so the folder is
`tests/deepweaver/` alongside `backend/`. Run from the root with the original
Python virtual environment activated. These standalone Python scripts use the
project's existing dependencies (python-dotenv, FastAPI, libsql, LangChain,
python-docx for exports). No separate pytest installation is required. The API
needs to be running on 127.0.0.1:8010; pass `--base-url http://127.0.0.1:8000`
if your local port differs. The tests load backend/.env and never store or print
the bearer token. Use a dedicated development Turso database, not production.

## Running the tests (PowerShell)

```powershell
# Terminal 1, from the project root:
.\multi-agent-venv\Scripts\Activate.ps1
python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

```powershell
# Terminal 2, from project root; activate the same environment.
python tests/deepweaver/diagnostics.py auth
python tests/deepweaver/diagnostics.py database

# API tests 01–15: one live research query, followed by duplicate check,
# retrieval, export checks, clear and delete of the NEW test conversation.
python tests/deepweaver/test_api.py --live-ai --allow-db-writes

# M01 creates a new test fixture (two live research turns) and keeps it for M05.
python tests/deepweaver/test_memory_m01.py --live-ai --allow-db-writes

# M02–M04: synthetic Turso fixtures, no live AI calls.
python tests/deepweaver/test_memory_m02.py --allow-db-writes
python tests/deepweaver/test_memory_m03.py --allow-db-writes
python tests/deepweaver/test_memory_m04.py --allow-db-writes

# M05: requires successful M01 and running API.
python tests/deepweaver/test_memory_m05.py before
# Stop the API with Ctrl+C; restart the same process/configuration.
python tests/deepweaver/test_memory_m05.py after
```

M05 reads the generated `backend/tests/test-output/memory-fixture.json` (IDs only) and compares
the four full SHA-256 fingerprints against `backend/tests/test-output/m05-baseline.json`. Do
not mutate that fixture between phases. The script cannot itself prove you
restarted the server; the tester must perform this step. Keep the fixture if
you need it for Q&A; otherwise delete that specific fixture manually via Swagger
after confirming the UUID. For a second run use fresh --state and --baseline
paths; do not overwrite old evidence.

## API mapping

| Test | Endpoint | Expected |
|---|---|---|
| 01 | GET /api/health | 200 |
| 02 | GET /api/health/db | 200 authenticated; 401 unauthenticated |
| 03 | POST /api/conversations | 201 |
| 04 | GET /api/conversations | 200, fixture included |
| 05 | GET /api/conversations/{id} | 200 |
| 06 | PATCH /api/conversations/{id} | 200, title persisted |
| 07 | PATCH /api/conversations/{id}/memory | 200 |
| 08 | POST /api/conversations/{id}/messages | 201 completed; repeat same request 200 |
| 09 | GET /api/conversations/{id}/messages | 200 |
| 10 | GET /api/conversations/{id}/messages/{mid} | 200 |
| 11 | GET /api/conversations/{id}/messages/{mid}/research-runs | 200 |
| 12 | GET /api/conversations/{id}/research-runs/{rid} | 200 |
| 13 | GET /api/conversations/{id}/export | 200 for md/docx/txt; contents and corrected filename |
| 14 | DELETE /api/conversations/{id}/messages | 204; empty history, removed run |
| 15 | DELETE /api/conversations/{id} | 204; 404 afterward |

## Troubleshooting commands

```powershell
python tests/deepweaver/diagnostics.py auth
python tests/deepweaver/diagnostics.py database
python tests/deepweaver/diagnostics.py messages --conversation-id YOUR_UUID
python tests/deepweaver/diagnostics.py lookup --request-id YOUR_REQUEST_UUID
python tests/deepweaver/diagnostics.py pipeline --live-ai
python tests/deepweaver/diagnostics.py persistence --allow-db-writes
```

The pipeline probe invokes the unchanged original pipeline and prints output
types/lengths. Its original print statements may emit report text, so review
output before sharing logs. Persistence compares raw LangChain text objects
with normalized strings; uses synthetic owners and newly created fixtures only.
The lookup uses the configured owner and exact M01 query as a fallback.

Never retry a timed-out POST blindly: inspect the test conversation/messages
first. Tests fail loudly on unexpected status; do not change assertions merely
to make tests pass. On API failure, the new fixture is retained for diagnosis.
M02–M04 and persistence probes clean up only their own newly created fixtures.
If setup fails or the process is killed, a test fixture may remain; check
printed IDs before removing it. These scripts do not edit tools.py, agents.py,
pipeline.py or any backend source file. They do not implement or test pending
scoped Q&A, HTTP streaming, automatic summaries or production auth.


## Validation status

The original manual live API and memory tests passed in the user's environment.
These reusable scripts were reconstructed from those checks and available backend
code; they are not verbatim copies of the historical interactive commands. All
API tests and M01–M05 passed against an isolated local SQLite test double with
a deterministic mock research pipeline and model, including a server restart.
Live Turso, actual provider calls, and the LangChain TextAccessor persistence
diagnostic must still be run in the user's environment. The test expects the
corrected title-only export filenames. No actual project source was edited.

The included docs/diagrams/ directory contains editable Graphviz DOT sources
and the two rendered PNG diagrams. The history sidebar is marked as planned,
rather than claimed as an implemented frontend.
