"""DeepWeaver FastAPI entry point."""

import os
from contextlib import asynccontextmanager
from pathlib import Path

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, HTTPException, Response
from fastapi.middleware.cors import CORSMiddleware
from backend.security.auth import build_auth

# Load backend/.env before importing modules that read environment variables.
load_dotenv(Path(__file__).resolve().parent / ".env")

from backend.database.connection import get_connection
from backend.database.schema import initialize_schema
from backend.routes.auth import router as auth_router
from backend.routes.conversations import build_conversations_router
from backend.routes.messages import build_messages_router
from backend.services.qa_adapter import answer_scoped_question, stream_scoped_question


def create_app(*, answerer=None, stream_answerer=None) -> FastAPI:
    get_current_user_id, validate_startup = build_auth()

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        validate_startup()
        initialize_schema()
        yield

    app = FastAPI(
        title="DeepWeaver API",
        description="Persistent research conversations, memory and exports.",
        version="1.0.0",
        lifespan=lifespan,
        debug=False,
    )

    origins = [x.strip() for x in os.getenv("DEEPWEAVER_CORS_ORIGINS", "").split(",") if x.strip()]
    if any(x == "*" for x in origins):
        raise RuntimeError("Configure explicit frontend origins, not wildcard CORS")
    if origins:
        app.add_middleware(
            CORSMiddleware, allow_origins=origins, allow_credentials=False,
            allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
            allow_headers=["Authorization", "Content-Type", "Accept"],
            expose_headers=["Content-Disposition"],
        )

    # Omit pipeline/resolver arguments: the existing service defaults invoke
    # backend.src.pipeline.run_research_pipeline and the configured Gemini model.
    app.include_router(auth_router)
    app.include_router(build_conversations_router(get_current_user_id))
    app.include_router(
        build_messages_router(get_current_user_id, answerer=answerer, stream_answerer=stream_answerer)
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


app = create_app(answerer=answer_scoped_question, stream_answerer=stream_scoped_question)


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="127.0.0.1", port=8000)
