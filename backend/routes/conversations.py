"""HTTP routes for persistent DeepWeaver conversation management."""

import logging
from collections.abc import Callable
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status

from backend.repositories.conversation_repository import NotFoundError, ConflictError
from backend.schemas.conversation import (
    ConversationCreate, ConversationUpdate, MemorySettingsUpdate,
    ConversationResponse, ConversationListResponse,
)
from backend.services import conversation_service as service
from backend.services.export_service import (
    ExportFormat,
    export_conversation_file,
)

logger = logging.getLogger(__name__)


def make_owner_dependency(get_current_user_id: Callable):
    """Require a trusted authenticated identity supplied by the host app."""
    def require_owner(response: Response, user_id: str = Depends(get_current_user_id)):
        if not isinstance(user_id, str) or not user_id.strip():
            raise HTTPException(status_code=401, detail="Authentication required")
        response.headers["Cache-Control"] = "no-store"
        return user_id

    return require_owner


def call_service(fn, *args, **kwargs):
    """Map domain exceptions without exposing provider or database errors."""
    try:
        return fn(*args, **kwargs)
    except NotFoundError:
        raise HTTPException(status_code=404, detail="Resource not found") from None
    except ConflictError:
        raise HTTPException(
            status_code=409, detail="Operation conflicts with the current resource state"
        ) from None
    except service.TurnExecutionError:
        raise HTTPException(
            status_code=502, detail="The response could not be completed"
        ) from None
    except HTTPException:
        raise
    except Exception as exc:
        # Error type only: do not log database URLs, tokens or raw provider errors.
        logger.error("Service operation %s failed (%s)", fn.__name__, type(exc).__name__)
        raise HTTPException(status_code=500, detail="Internal service error") from None


def build_conversations_router(get_current_user_id: Callable) -> APIRouter:
    router = APIRouter(prefix="/api/conversations", tags=["Conversations"])
    require_owner = make_owner_dependency(get_current_user_id)

    @router.post("", response_model=ConversationResponse, status_code=status.HTTP_201_CREATED)
    def create(data: ConversationCreate, user_id: str = Depends(require_owner)):
        return call_service(service.create_conversation, user_id, data)

    @router.get("", response_model=ConversationListResponse)
    def list_all(
        archived: bool = False,
        search: str = Query(default="", max_length=200),
        limit: int = Query(default=20, ge=1, le=100),
        offset: int = Query(default=0, ge=0),
        user_id: str = Depends(require_owner),
    ):
        return call_service(
            service.list_conversations, user_id,
            archived=archived, search=search, limit=limit, offset=offset,
        )

    @router.get("/{conversation_id}", response_model=ConversationResponse)
    def get(conversation_id: UUID, user_id: str = Depends(require_owner)):
        return call_service(service.get_conversation, user_id, conversation_id)

    @router.patch("/{conversation_id}", response_model=ConversationResponse)
    def update(
        conversation_id: UUID, data: ConversationUpdate,
        user_id: str = Depends(require_owner),
    ):
        return call_service(service.update_conversation, user_id, conversation_id, data)

    @router.patch("/{conversation_id}/memory", response_model=ConversationResponse)
    def update_memory(
        conversation_id: UUID, data: MemorySettingsUpdate,
        user_id: str = Depends(require_owner),
    ):
        return call_service(service.update_memory_settings, user_id, conversation_id, data)

    @router.delete("/{conversation_id}", status_code=status.HTTP_204_NO_CONTENT,
                   response_class=Response)
    def delete(conversation_id: UUID, user_id: str = Depends(require_owner)):
        call_service(service.delete_conversation, user_id, conversation_id)
        return Response(status_code=204, headers={"Cache-Control": "no-store"})

    @router.get("/{conversation_id}/export", response_class=Response)
    def export(
        conversation_id: UUID,
        format: ExportFormat = Query(default="md"),
        include_research_artifacts: bool = True,
        include_raw_sources: bool = False,
        user_id: str = Depends(require_owner),
    ):
        result = call_service(
            export_conversation_file, user_id, conversation_id, format=format,
            include_research_artifacts=include_research_artifacts,
            include_raw_sources=include_raw_sources,
        )
        return Response(
            content=result.content,
            media_type=result.media_type,
            headers={
                "Content-Disposition": f'attachment; filename="{result.filename}"',
                "Cache-Control": "no-store",
                "X-Content-Type-Options": "nosniff",
            },
        )

    return router
