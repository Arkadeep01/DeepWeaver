"""Persist ordered user/assistant turns and assistant streaming state."""

import json
from uuid import UUID, uuid4

from backend.schemas.message import (
    MessageCreate, MessageResponse, MessageListResponse, MessageStatus,
)
from .conversation_repository import (
    NotFoundError, ConflictError, repository_connection, require_conversation,
    touch_conversation, normalize_id, validate_page, utc_now, as_utc, encode_json,
)

MESSAGE_FIELDS = (
    "id", "conversation_id", "role", "content", "sequence", "status",
    "metadata", "request_id", "created_at", "updated_at",
)
MESSAGE_COLUMNS = ", ".join(f"m.{field}" for field in MESSAGE_FIELDS)
ACTIVE = {"pending", "streaming"}
TERMINAL = {"completed", "failed", "interrupted"}


def message_from_row(row):
    data = dict(zip(MESSAGE_FIELDS, row))
    data["metadata"] = json.loads(data["metadata"])
    for field in ("created_at", "updated_at"):
        data[field] = as_utc(data[field])
    return MessageResponse.model_validate(data)


def _get(conn, user_id, message_id):
    row = conn.execute(
        f"""SELECT {MESSAGE_COLUMNS} FROM messages m
            JOIN conversations c ON c.id = m.conversation_id
            WHERE m.id = ? AND c.user_id = ?""",
        (normalize_id(message_id), user_id),
    ).fetchone()
    if row is None:
        raise NotFoundError("Message not found")
    return message_from_row(row)


def get_message(user_id: str, message_id: UUID | str) -> MessageResponse:
    with repository_connection() as conn:
        return _get(conn, user_id, message_id)


def list_messages(user_id: str, conversation_id: UUID | str, *,
                  limit: int = 50, offset: int = 0) -> MessageListResponse:
    validate_page(limit, offset)
    with repository_connection() as conn:
        cid, _ = require_conversation(conn, user_id, conversation_id)
        total = conn.execute(
            "SELECT COUNT(*) FROM messages WHERE conversation_id = ?", (cid,)
        ).fetchone()[0]
        rows = conn.execute(
            f"""SELECT {MESSAGE_COLUMNS} FROM messages m
                WHERE m.conversation_id = ?
                ORDER BY m.sequence ASC LIMIT ? OFFSET ?""",
            (cid, limit, offset),
        ).fetchall()
        return MessageListResponse(items=[message_from_row(row) for row in rows],
                                   total=total, limit=limit, offset=offset)


def begin_turn(user_id: str, conversation_id: UUID | str,
               data: MessageCreate, *, turn_metadata: dict | None = None
               ) -> tuple[MessageResponse, MessageResponse, bool]:
    """Atomically create a user message and pending assistant message.

    Returns (user_message, assistant_message, created). Only execute AI work
    when created is True; repeated request IDs return the original turn.
    """
    rid = str(data.request_id)
    with repository_connection(write=True) as conn:
        cid, archived = require_conversation(conn, user_id, conversation_id)
        rows = conn.execute(
            f"""SELECT {MESSAGE_COLUMNS} FROM messages m
                WHERE m.conversation_id = ? AND m.request_id = ?
                ORDER BY m.sequence ASC""", (cid, rid),
        ).fetchall()
        if rows:
            messages = [message_from_row(row) for row in rows]
            if len(messages) != 2 or messages[0].role.value != "user" or messages[1].role.value != "assistant":
                raise ConflictError("Existing request has an incomplete turn")
            if messages[0].content != data.content:
                raise ConflictError("Request ID already used for a different message")
            if turn_metadata is not None:
                recorded = messages[0].metadata
                previous_scope = (recorded.get("mode", "research"),
                                  recorded.get("research_run_id"))
                requested_scope = (turn_metadata.get("mode", "research"),
                                   turn_metadata.get("research_run_id"))
                if previous_scope != requested_scope:
                    raise ConflictError("Request ID already used for a different mode or report")
            return messages[0], messages[1], False

        if archived:
            raise ConflictError("Unarchive the conversation before sending messages")
        active = conn.execute(
            """SELECT 1 FROM messages
               WHERE conversation_id = ? AND role = 'assistant'
               AND status IN ('pending', 'streaming') LIMIT 1""", (cid,),
        ).fetchone()
        if active:
            raise ConflictError("Another response is already in progress")

        sequence = conn.execute(
            "SELECT COALESCE(MAX(sequence), 0) FROM messages WHERE conversation_id = ?",
            (cid,),
        ).fetchone()[0] + 1

        user_message_id, assistant_message_id = str(uuid4()), str(uuid4())
        now = utc_now()
        sql = """INSERT INTO messages
                 (id, conversation_id, role, content, sequence, status, request_id,
                  created_at, updated_at, metadata)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"""
        metadata_json = encode_json(turn_metadata or {})
        conn.execute(sql, (user_message_id, cid, "user", data.content, sequence,
                           "completed", rid, now, now, metadata_json))
        conn.execute(sql, (assistant_message_id, cid, "assistant", "", sequence + 1,
                           "pending", rid, now, now, metadata_json))
        touch_conversation(conn, cid)
        return _get(conn, user_id, user_message_id), _get(conn, user_id, assistant_message_id), True


def recent_completed_messages(user_id: str, conversation_id: UUID | str, *,
                              limit: int = 10,
                              before_sequence: int | None = None) -> list[MessageResponse]:
    """Return bounded history oldest-first, excluding unfinished responses."""
    validate_page(limit, 0)
    with repository_connection() as conn:
        cid, _ = require_conversation(conn, user_id, conversation_id)
        where = "m.conversation_id = ? AND m.status = 'completed'"
        params = [cid]
        if before_sequence is not None:
            where += " AND m.sequence < ?"
            params.append(before_sequence)
        rows = conn.execute(
            f"""SELECT {MESSAGE_COLUMNS} FROM messages m WHERE {where}
                ORDER BY m.sequence DESC LIMIT ?""", (*params, limit),
        ).fetchall()
        return [message_from_row(row) for row in reversed(rows)]


def _update_assistant(conn, user_id, message_id, status, content=None, metadata=None):
    message = _get(conn, user_id, message_id)
    status = MessageStatus(status).value
    current = message.status.value
    if message.role.value != "assistant":
        raise ConflictError("Only assistant messages can be updated here")
    if current not in ACTIVE:
        raise ConflictError("Assistant response has already finished")
    if status not in {"streaming", *TERMINAL}:
        raise ConflictError("Invalid assistant status transition")

    # Update with full accumulated text, not just the latest token.
    conn.execute(
        """UPDATE messages SET status = ?, content = ?, metadata = ?, updated_at = ?
           WHERE id = ?""",
        (status, message.content if content is None else content,
         encode_json(message.metadata if metadata is None else metadata),
         utc_now(), str(message.id)),
    )
    touch_conversation(conn, str(message.conversation_id))
    return _get(conn, user_id, str(message.id))


def update_assistant_message(user_id: str, message_id: UUID | str,
                             status: MessageStatus | str, *,
                             content: str | None = None,
                             metadata: dict | None = None) -> MessageResponse:
    """Checkpoint or finish a Q&A response. Research uses its own finalizer."""
    status = MessageStatus(status).value
    with repository_connection(write=True) as conn:
        message = _get(conn, user_id, message_id)
        if status in TERMINAL and conn.execute(
            """SELECT 1 FROM research_runs WHERE message_id = ?
               AND status IN ('pending', 'running') LIMIT 1""",
            (str(message.id),),
        ).fetchone():
            raise ConflictError("Finalize the active research run instead")
        return _update_assistant(conn, user_id, message_id, status, content, metadata)
