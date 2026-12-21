"""DeepWeaver FastAPI entry point for local, single-user development."""

import os
import secrets
from contextlib import asynccontextmanager
from pathlib import Path

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, HTTPException, Response
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

# Load backend/.env before importing modules that read environment variables.
load_dotenv(Path(__file__).resolve().parent / ".env")

from backend.database.connection import get_connection
from backend.routes.conversations import build_conversations_router
from backend.routes.messages import build_messages_router


def create_app(*, answerer=None) -> FastAPI:
    # This token authorizes one stable local owner, not multiple user accounts.
    token = os.getenv("DEEPWEAVER_API_TOKEN", "")
    owner_id = os.getenv("DEEPWEAVER_OWNER_ID", "local-user").strip()
    bearer = HTTPBearer(auto_error=False, scheme_name="DeepWeaverBearer")

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        if len(token) < 32 or not owner_id:
            raise RuntimeError(
                "Set DEEPWEAVER_API_TOKEN (at least 32 characters) "
                "and a non-empty DEEPWEAVER_OWNER_ID in backend/.env."
            )
        # Schema setup is explicit; never run DDL or AI research on startup.
        yield

    def get_current_user_id(
        credentials: HTTPAuthorizationCredentials | None = Depends(bearer),
    ) -> str:
        if (
            not token
            or credentials is None
            or credentials.scheme.lower() != "bearer"
            or not secrets.compare_digest(
                credentials.credentials.encode("utf-8"), token.encode("utf-8")
            )
        ):
            raise HTTPException(
                status_code=401,
                detail="Invalid or missing API token",
                headers={"WWW-Authenticate": "Bearer"},
            )
        return owner_id

    app = FastAPI(
        title="DeepWeaver API",
        description="Persistent research conversations, memory and exports.",
        version="1.0.0",
        lifespan=lifespan,
        debug=False,
    )

    # Omit pipeline/resolver arguments: the existing service defaults invoke
    # backend.src.pipeline.run_research_pipeline and the configured Gemini model.
    app.include_router(build_conversations_router(get_current_user_id))
    app.include_router(
        build_messages_router(get_current_user_id, answerer=answerer)
    )

    @app.get("/api/health", tags=["Health"])
    def health(response: Response):
        response.headers["Cache-Control"] = "no-store"
        return {"status": "ok", "service": "deepweaver"}

    @app.get("/api/health/db", tags=["Health"])
    def database_health(
        response: Response,
        user_id: str = Depends(get_current_user_id),
    ):
        response.headers["Cache-Control"] = "no-store"
        conn = None
        try:
            conn = get_connection()
            result = conn.execute("SELECT 1").fetchone()
            if not result or result[0] != 1:
                raise RuntimeError("Unexpected database result")
        except Exception:
            raise HTTPException(
                status_code=503, detail="Database unavailable"
            ) from None
        finally:
            if conn is not None:
                try:
                    conn.close()
                except Exception:
                    # Do not leak driver errors or database credentials.
                    pass
        return {"status": "ok", "database": "turso"}

    return app


app = create_app()


if __name__ == "__main__":
    import uvicorn

    # Development server: do not expose the single-user token setup publicly.
    uvicorn.run(app, host="127.0.0.1", port=8010)
