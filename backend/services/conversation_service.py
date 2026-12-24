"""Conversation lifecycle and persistent research/scoped-Q&A orchestration."""

import logging
from collections.abc import Callable, Iterable
from dataclasses import dataclass
from typing import Literal
from uuid import UUID

from backend.repositories import conversation_repository as conversations
from backend.repositories import message_repository as messages
from backend.repositories import research_repository as research
from backend.schemas.conversation import (
    ConversationCreate, ConversationUpdate, MemorySettingsUpdate,
)
from backend.schemas.message import MessageCreate, MessageResponse
from backend.security.limits import acquire_research_slot, enforce_user_research_limit, release_research_slot

from .memory_service import MemoryContext, build_memory
from .context_adapter import resolve_query
from .research_service import run_research

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class AnswerContext:
    """Contract for adapting the existing scoped Q&A handler."""
    memory: MemoryContext
    research_run: dict | None


@dataclass(frozen=True)
class TurnResult:
    user_message: MessageResponse
    assistant_message: MessageResponse
    created: bool
    research_run: dict | None = None


class TurnExecutionError(RuntimeError):
    """Safe service error; original provider error remains chained."""


def create_conversation(user_id: str, data: ConversationCreate):
    return conversations.create_conversation(user_id, data)


def get_conversation(user_id: str, conversation_id: UUID | str):
    return conversations.get_conversation(user_id, conversation_id)


def list_conversations(user_id: str, **filters):
    return conversations.list_conversations(user_id, **filters)


def update_conversation(user_id: str, conversation_id: UUID | str, data: ConversationUpdate):
    return conversations.update_conversation(user_id, conversation_id, data)


def update_memory_settings(user_id: str, conversation_id: UUID | str, data: MemorySettingsUpdate):
    return conversations.update_memory_settings(user_id, conversation_id, data)


def list_messages(user_id: str, conversation_id: UUID | str, **pagination):
    return messages.list_messages(user_id, conversation_id, **pagination)


def clear_conversation(user_id: str, conversation_id: UUID | str):
    return conversations.clear_conversation(user_id, conversation_id)


def delete_conversation(user_id: str, conversation_id: UUID | str):
    return conversations.delete_conversation(user_id, conversation_id)


def _resolve_selected_run(user_id, conversation_id, run_id):
    if run_id is None:
        return None
    run = research.get_research_run(user_id, run_id)
    source_message = messages.get_message(user_id, run["message_id"])
    if source_message.conversation_id != UUID(str(conversation_id)):
        raise conversations.NotFoundError("Research run not found in this conversation")
    if run["status"] != "completed":
        raise conversations.ConflictError("Selected research run is not complete")
    return run


def _answer(user_id, assistant_id, question, answerer, context, on_chunk):
    """Accept complete text or an iterator of text chunks from the existing handler."""
    output = answerer(question, context)
    chunks = (output,) if isinstance(output, str) else iter(output)
    parts: list[str] = []
    uncheckpointed = 0
    last_content = ""
    try:
        for chunk in chunks:
            if not isinstance(chunk, str):
                raise TypeError("Q&A handler must yield text chunks")
            if not chunk:
                continue
            parts.append(chunk)
            uncheckpointed += len(chunk)
            if uncheckpointed >= 1024 or len(parts) == 1:
                last_content = "".join(parts)
                messages.update_assistant_message(
                    user_id, assistant_id, "streaming", content=last_content,
                )
                uncheckpointed = 0
            if on_chunk is not None:
                on_chunk(chunk)
    except (Exception, KeyboardInterrupt):
        # Persist the latest accumulated partial text before marking failure.
        if parts and "".join(parts) != last_content:
            try:
                messages.update_assistant_message(
                    user_id, assistant_id, "streaming", content="".join(parts),
                )
            except Exception:
                logger.warning("Could not checkpoint partial response %s", assistant_id)
        raise
    finally:
        close = getattr(chunks, "close", None)
        if close is not None:
            close()

    content = "".join(parts)
    if not content.strip():
        raise ValueError("The Q&A handler returned no answer")
    return messages.update_assistant_message(
        user_id, assistant_id, "completed", content=content,
    )


def submit_message(
    user_id: str,
    conversation_id: UUID | str,
    data: MessageCreate,
    *,
    mode: Literal["research", "qa"] = "research",
    research_run_id: UUID | str | None = None,
    answerer: Callable[[str, AnswerContext], str | Iterable[str]] | None = None,
    pipeline: Callable[[str], dict] | None = None,
    resolver: Callable[[list[tuple[str, str]]], str] | None = None,
    on_chunk: Callable[[str], None] | None = None,
) -> TurnResult:
    """Persist a turn, then run research or the existing scoped Q&A handler.

    user_id must be derived from a trusted server identity.
    Only a newly created turn may invoke an AI model.
    mode and research_run_id are chosen by the existing API/UI, not inferred.
    """
    if mode not in ("research", "qa"):
        raise ValueError("Unsupported execution mode")
    if mode == "qa" and answerer is None:
        raise ValueError("An existing scoped Q&A handler must be supplied")
    if mode == "qa" and research_run_id is None:
        raise conversations.ConflictError("Select a completed research run for Q&A")
    if mode == "research" and research_run_id is not None:
        raise ValueError("A saved report can only be selected for Q&A")

    # Validate explicit report scope before creating an assistant placeholder.
    selected_run = _resolve_selected_run(user_id, conversation_id, research_run_id)
    turn_metadata = {"mode": mode, "research_run_id": (
        str(UUID(str(research_run_id))) if research_run_id is not None else None
    )}
    user_message, assistant, created = messages.begin_turn(
        user_id, conversation_id, data, turn_metadata=turn_metadata,
    )
    if not created:
        # Do not restart model execution for a duplicate request.
        runs = research.list_research_runs(user_id, assistant.id)
        return TurnResult(user_message, assistant, False, runs[0] if runs else None)

    try:
        memory = build_memory(
            user_id, conversation_id, before_sequence=user_message.sequence,
            research_run_id=selected_run["id"] if mode == "qa" else None,
        )
        if mode == "research":
            resolved = resolve_query(data.content, memory, resolver=resolver)
            if resolved.requires_clarification:
                assistant = messages.update_assistant_message(
                    user_id, assistant.id, "completed", content=resolved.query,
                    metadata={"requires_clarification": True},
                )
                return TurnResult(user_message, assistant, True)

            enforce_user_research_limit(user_id)
            acquire_research_slot()
            try:
                run = run_research(user_id, assistant.id, resolved.query, pipeline=pipeline)
            finally:
                release_research_slot()
            return TurnResult(user_message, messages.get_message(user_id, assistant.id), True, run)

        assistant = _answer(
            user_id, assistant.id, data.content, answerer,
            AnswerContext(memory=memory, research_run=selected_run), on_chunk,
        )
        return TurnResult(user_message, assistant, True)
    except (Exception, KeyboardInterrupt) as exc:
        # Research service may already have finalized the assistant. A pending
        # response (including context-resolution failure) is finalized here.
        try:
            current = messages.get_message(user_id, assistant.id)
            if current.status.value in {"pending", "streaming"}:
                status = "interrupted" if isinstance(exc, KeyboardInterrupt) else "failed"
                messages.update_assistant_message(
                    user_id, assistant.id, status, metadata={**current.metadata, "error": f"turn_{status}"},
                )
        except Exception:
            logger.warning("Could not finalize turn %s", assistant.id)
        if isinstance(exc, KeyboardInterrupt):
            raise
        raise TurnExecutionError("The response could not be completed.") from exc
