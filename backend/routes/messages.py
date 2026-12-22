"""HTTP routes for persistent messages and research artifacts."""

from collections.abc import Callable
from datetime import datetime
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from pydantic import BaseModel, model_validator
from fastapi.responses import StreamingResponse
from backend.services.stream_service import stream_turn

from backend.repositories import message_repository as message_repo
from backend.repositories.conversation_repository import NotFoundError
from backend.schemas.message import MessageCreate, MessageResponse, MessageListResponse
from backend.services import conversation_service as service
from backend.services import research_service

from .conversations import call_service, make_owner_dependency


class MessageSubmit(MessageCreate):
    """Client submits a new research or scoped Q&A turn."""
    mode: Literal["research", "qa"] = "research"
    research_run_id: UUID | None = None

    @model_validator(mode="after")
    def validate_scope(self):
        if self.mode == "research" and self.research_run_id is not None:
            raise ValueError("research_run_id is only supported in qa mode")
        if self.mode == "qa" and self.research_run_id is None:
            raise ValueError("research_run_id is required in qa mode")
        return self


class ResearchRunResponse(BaseModel):
    id: UUID
    message_id: UUID
    topic: str
    search_results: str | None
    scraped_content: str | None
    report: str | None
    feedback: str | None
    status: Literal["pending", "running", "completed", "failed", "interrupted"]
    created_at: datetime
    completed_at: datetime | None


class TurnResponse(BaseModel):
    user_message: MessageResponse
    assistant_message: MessageResponse
    created: bool
    research_run: ResearchRunResponse | None = None


def _get_thread_message(user_id: str, conversation_id: UUID, message_id: UUID):
    message = message_repo.get_message(user_id, message_id)
    if message.conversation_id != conversation_id:
        raise NotFoundError("Message not found in this conversation")
    return message


def _get_thread_run(user_id: str, conversation_id: UUID, run_id: UUID):
    run = research_service.get_research_run(user_id, run_id)
    _get_thread_message(user_id, conversation_id, UUID(str(run["message_id"])))
    return run


def _list_thread_runs(user_id: str, conversation_id: UUID, message_id: UUID):
    _get_thread_message(user_id, conversation_id, message_id)
    return research_service.list_research_runs(user_id, message_id)


def build_messages_router(
    get_current_user_id: Callable, *,
    answerer: Callable | None = None,
    stream_answerer: Callable | None = None,
    pipeline: Callable | None = None,
    resolver: Callable | None = None,
) -> APIRouter:
    """Inject trusted identity and optional existing AI handlers at app startup.

    Synchronous route functions allow FastAPI to run blocking database/model
    calls outside the event loop. HTTP streaming is a separate integration.
    """
    router = APIRouter(prefix="/api/conversations", tags=["Messages and research"])
    require_owner = make_owner_dependency(get_current_user_id)

    @router.get("/{conversation_id}/messages", response_model=MessageListResponse)
    def list_messages(
        conversation_id: UUID,
        limit: int = Query(default=50, ge=1, le=100),
        offset: int = Query(default=0, ge=0),
        user_id: str = Depends(require_owner),
    ):
        return call_service(
            service.list_messages, user_id, conversation_id, limit=limit, offset=offset,
        )

    @router.post("/{conversation_id}/messages", response_model=TurnResponse,
                 status_code=status.HTTP_201_CREATED)
    def submit(
        conversation_id: UUID, data: MessageSubmit, response: Response,
        user_id: str = Depends(require_owner),
    ):
        if data.mode == "qa" and answerer is None:
            raise HTTPException(status_code=501, detail="Scoped Q&A is not configured")
        # Reuse only the validated fields expected by the existing service.
        message = MessageCreate(content=data.content, request_id=data.request_id)
        result = call_service(
            service.submit_message, user_id, conversation_id, message,
            mode=data.mode, research_run_id=data.research_run_id,
            answerer=answerer, pipeline=pipeline, resolver=resolver,
        )
        if not result.created:
            response.status_code = (
                202 if result.assistant_message.status.value in {"pending", "streaming"}
                else 200
            )
        return TurnResponse(
            user_message=result.user_message,
            assistant_message=result.assistant_message,
            created=result.created,
            research_run=result.research_run,
        )

    @router.post("/{conversation_id}/messages/stream", response_class=StreamingResponse)
    def submit_stream(
        conversation_id: UUID, data: MessageSubmit,
        user_id: str = Depends(require_owner),
    ):
        if data.mode != "qa":
            raise HTTPException(status_code=422, detail="Streaming is available for scoped Q&A only")
        if stream_answerer is None:
            raise HTTPException(status_code=501, detail="Streaming Q&A is not configured")
        # Validate ownership and saved report before sending headers. The actual
        # service repeats these checks within its normal turn orchestration.
        call_service(service.get_conversation, user_id, conversation_id)
        call_service(service._resolve_selected_run, user_id, conversation_id, data.research_run_id)
        message = MessageCreate(content=data.content, request_id=data.request_id)

        def execute(on_chunk):
            return service.submit_message(
                user_id, conversation_id, message, mode="qa",
                research_run_id=data.research_run_id, answerer=stream_answerer,
                on_chunk=on_chunk,
            )

        return StreamingResponse(
            stream_turn(execute), media_type="text/event-stream",
            headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"},
        )

    @router.get("/{conversation_id}/messages/{message_id}", response_model=MessageResponse)
    def get_message(
        conversation_id: UUID, message_id: UUID,
        user_id: str = Depends(require_owner),
    ):
        return call_service(_get_thread_message, user_id, conversation_id, message_id)

    @router.delete("/{conversation_id}/messages", status_code=status.HTTP_204_NO_CONTENT,
                   response_class=Response)
    def clear(conversation_id: UUID, user_id: str = Depends(require_owner)):
        call_service(service.clear_conversation, user_id, conversation_id)
        return Response(status_code=204, headers={"Cache-Control": "no-store"})

    @router.get("/{conversation_id}/messages/{message_id}/research-runs",
                response_model=list[ResearchRunResponse])
    def list_research_runs(
        conversation_id: UUID, message_id: UUID,
        user_id: str = Depends(require_owner),
    ):
        return call_service(_list_thread_runs, user_id, conversation_id, message_id)

    @router.get("/{conversation_id}/research-runs/{run_id}",
                response_model=ResearchRunResponse)
    def get_research_run(
        conversation_id: UUID, run_id: UUID,
        user_id: str = Depends(require_owner),
    ):
        return call_service(_get_thread_run, user_id, conversation_id, run_id)

    return router
