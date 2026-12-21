"""Ownership-scoped conversation persistence and shared repository helpers."""

import json
from contextlib import contextmanager
from datetime import datetime, timezone
from uuid import UUID, uuid4

from backend.database.connection import get_connection
from backend.schemas.conversation import (
    ConversationCreate,
    ConversationUpdate,
    MemorySettingsUpdate,
    ConversationResponse,
    ConversationListResponse,
)


class NotFoundError(LookupError):
    """Resource missing or not owned by the current user."""


class ConflictError(RuntimeError):
    """Operation conflicts with the current resource state."""


def utc_now():
    return datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S.%f")


def as_utc(value):
    if value is None:
        return None
    result = datetime.fromisoformat(value) if isinstance(value, str) else value
    return result.replace(tzinfo=timezone.utc) if result.tzinfo is None else result.astimezone(timezone.utc)


def encode_json(value):
    return json.dumps(value, ensure_ascii=False, allow_nan=False)


def validate_owner(user_id):
    if not isinstance(user_id, str) or not user_id.strip():
        raise ValueError("A trusted user_id is required")


def normalize_id(value):
    return str(UUID(str(value)))


def validate_page(limit, offset):
    if not 1 <= limit <= 100 or offset < 0:
        raise ValueError("limit must be 1–100 and offset must be non-negative")


@contextmanager
def repository_connection(write=False):
    """Open a short-lived transaction; enable FK checks on every connection."""
    conn = get_connection()
    try:
        conn.execute("PRAGMA foreign_keys = ON")
        result = conn.execute("PRAGMA foreign_keys").fetchone()
        if not result or result[0] != 1:
            raise RuntimeError("Foreign-key enforcement unavailable")

        # Serialize writes before computing message sequence numbers.
        conn.execute("BEGIN IMMEDIATE" if write else "BEGIN")
        try:
            yield conn
            conn.commit()
        except Exception:
            conn.rollback()
            raise
    finally:
        conn.close()


def require_conversation(conn, user_id, conversation_id):
    validate_owner(user_id)
    cid = normalize_id(conversation_id)
    row = conn.execute(
        "SELECT id, is_archived FROM conversations WHERE id = ? AND user_id = ?",
        (cid, user_id),
    ).fetchone()
    if row is None:
        raise NotFoundError("Conversation not found")
    return cid, bool(row[1])


def touch_conversation(conn, conversation_id):
    conn.execute(
        "UPDATE conversations SET updated_at = ? WHERE id = ?",
        (utc_now(), conversation_id),
    )


CONVERSATION_FIELDS = (
    "id", "title", "scope", "memory_enabled", "memory_window", "memory_scope",
    "summarize_history", "is_archived", "created_at", "updated_at",
)
CONVERSATION_COLUMNS = ", ".join(CONVERSATION_FIELDS)


def conversation_from_row(row):
    data = dict(zip(CONVERSATION_FIELDS, row))
    data["scope"] = json.loads(data["scope"])
    for field in ("memory_enabled", "summarize_history", "is_archived"):
        data[field] = bool(data[field])
    for field in ("created_at", "updated_at"):
        data[field] = as_utc(data[field])
    return ConversationResponse.model_validate(data)


def _get(conn, user_id, cid):
    row = conn.execute(
        f"SELECT {CONVERSATION_COLUMNS} FROM conversations WHERE id = ? AND user_id = ?",
        (cid, user_id),
    ).fetchone()
    if row is None:
        raise NotFoundError("Conversation not found")
    return conversation_from_row(row)


def create_conversation(user_id: str, data: ConversationCreate) -> ConversationResponse:
    validate_owner(user_id)
    cid = str(uuid4())
    now = utc_now()
    with repository_connection(write=True) as conn:
        conn.execute(
            """INSERT INTO conversations
               (id, user_id, title, scope, memory_enabled, memory_window,
                memory_scope, summarize_history, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (cid, user_id, data.title, encode_json(data.scope),
             int(data.memory_enabled), data.memory_window, data.memory_scope,
             int(data.summarize_history), now, now),
        )
        return _get(conn, user_id, cid)


def get_conversation(user_id: str, conversation_id: UUID | str) -> ConversationResponse:
    with repository_connection() as conn:
        cid, _ = require_conversation(conn, user_id, conversation_id)
        return _get(conn, user_id, cid)


def list_conversations(user_id: str, *, archived: bool = False,
                       search: str = "", limit: int = 20,
                       offset: int = 0) -> ConversationListResponse:
    validate_owner(user_id)
    validate_page(limit, offset)
    where = "user_id = ? AND is_archived = ?"
    params = [user_id, int(archived)]
    if search.strip():
        where += " AND instr(lower(title), lower(?)) > 0"
        params.append(search.strip())

    with repository_connection() as conn:
        total = conn.execute(
            f"SELECT COUNT(*) FROM conversations WHERE {where}", tuple(params)
        ).fetchone()[0]
        rows = conn.execute(
            f"""SELECT {CONVERSATION_COLUMNS} FROM conversations WHERE {where}
                ORDER BY updated_at DESC, id DESC LIMIT ? OFFSET ?""",
            (*params, limit, offset),
        ).fetchall()
        return ConversationListResponse(
            items=[conversation_from_row(row) for row in rows],
            total=total, limit=limit, offset=offset,
        )


def _update(user_id, conversation_id, changes, allowed):
    if not set(changes).issubset(allowed):
        raise ValueError("Unsupported conversation fields")
    with repository_connection(write=True) as conn:
        cid, _ = require_conversation(conn, user_id, conversation_id)
        if changes:
            values = {}
            for key, value in changes.items():
                if key == "scope":
                    value = encode_json(value)
                elif isinstance(value, bool):
                    value = int(value)
                values[key] = value

            # A scope change or disabled summarization invalidates the summary.
            if "scope" in changes or changes.get("summarize_history") is False:
                values["memory_summary"] = None
                values["summary_through_sequence"] = None
            values["updated_at"] = utc_now()
            assignments = ", ".join(f"{key} = ?" for key in values)
            conn.execute(
                f"UPDATE conversations SET {assignments} WHERE id = ? AND user_id = ?",
                (*values.values(), cid, user_id),
            )
        return _get(conn, user_id, cid)


def update_conversation(user_id: str, conversation_id: UUID | str,
                        data: ConversationUpdate) -> ConversationResponse:
    return _update(
        user_id, conversation_id, data.model_dump(exclude_unset=True),
        {"title", "scope", "is_archived"},
    )


def update_memory_settings(user_id: str, conversation_id: UUID | str,
                           data: MemorySettingsUpdate) -> ConversationResponse:
    return _update(
        user_id, conversation_id, data.model_dump(exclude_unset=True),
        {"memory_enabled", "memory_window", "memory_scope", "summarize_history"},
    )


def clear_conversation(user_id: str, conversation_id: UUID | str) -> None:
    """Remove messages and runs, retaining the conversation and settings."""
    with repository_connection(write=True) as conn:
        cid, _ = require_conversation(conn, user_id, conversation_id)
        conn.execute("DELETE FROM messages WHERE conversation_id = ?", (cid,))
        conn.execute(
            """UPDATE conversations
               SET memory_summary = NULL, summary_through_sequence = NULL, updated_at = ?
               WHERE id = ? AND user_id = ?""",
            (utc_now(), cid, user_id),
        )


def delete_conversation(user_id: str, conversation_id: UUID | str) -> None:
    """Delete the conversation, messages and runs via FK cascade."""
    with repository_connection(write=True) as conn:
        cid, _ = require_conversation(conn, user_id, conversation_id)
        conn.execute(
            "DELETE FROM conversations WHERE id = ? AND user_id = ?", (cid, user_id)
        )
