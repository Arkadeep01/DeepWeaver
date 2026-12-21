"""Persist research artifacts returned by the unchanged research pipeline."""

from uuid import UUID, uuid4

from .conversation_repository import (
    NotFoundError, ConflictError, repository_connection,
    normalize_id, utc_now, as_utc, encode_json,
)
from .message_repository import _get as get_message_in_transaction, _update_assistant

RUN_FIELDS = (
    "id", "message_id", "topic", "search_results", "scraped_content",
    "report", "feedback", "status", "created_at", "completed_at",
)
RUN_COLUMNS = ", ".join(f"r.{field}" for field in RUN_FIELDS)


def _from_row(row):
    data = dict(zip(RUN_FIELDS, row))
    for key in ("created_at", "completed_at"):
        data[key] = as_utc(data[key])
    return data


def _get(conn, user_id, run_id):
    row = conn.execute(
        f"""SELECT {RUN_COLUMNS} FROM research_runs r
            JOIN messages m ON m.id = r.message_id
            JOIN conversations c ON c.id = m.conversation_id
            WHERE r.id = ? AND c.user_id = ?""",
        (normalize_id(run_id), user_id),
    ).fetchone()
    if row is None:
        raise NotFoundError("Research run not found")
    return _from_row(row)


def create_research_run(user_id: str, message_id: UUID | str, topic: str) -> dict:
    """Reserve a run before calling run_research_pipeline(topic)."""
    if not isinstance(topic, str) or not topic.strip():
        raise ValueError("Research topic cannot be empty")
    with repository_connection(write=True) as conn:
        message = get_message_in_transaction(conn, user_id, message_id)
        if message.role.value != "assistant" or message.status.value not in {"pending", "streaming"}:
            raise ConflictError("Research must attach to an active assistant message")
        mid = str(message.id)
        if conn.execute(
            """SELECT 1 FROM research_runs WHERE message_id = ?
               AND status IN ('pending', 'running') LIMIT 1""", (mid,),
        ).fetchone():
            raise ConflictError("A research run is already active")
        rid = str(uuid4())
        conn.execute(
            """INSERT INTO research_runs (id, message_id, topic, status, created_at)
               VALUES (?, ?, ?, 'running', ?)""",
            (rid, mid, topic, utc_now()),
        )
        return _get(conn, user_id, rid)


def get_research_run(user_id: str, run_id: UUID | str) -> dict:
    with repository_connection() as conn:
        return _get(conn, user_id, run_id)


def list_research_runs(user_id: str, message_id: UUID | str) -> list[dict]:
    with repository_connection() as conn:
        message = get_message_in_transaction(conn, user_id, message_id)
        rows = conn.execute(
            f"""SELECT {RUN_COLUMNS} FROM research_runs r WHERE r.message_id = ?
                ORDER BY r.created_at DESC, r.id DESC""", (str(message.id),),
        ).fetchall()
        return [_from_row(row) for row in rows]


def _artifact(value):
    """Preserve strings; serialize structured JSON-compatible output as TEXT."""
    return value if isinstance(value, str) else encode_json(value)


def complete_research_run(user_id: str, run_id: UUID | str, result: dict, *,
                          assistant_content: str | None = None,
                          metadata: dict | None = None) -> dict:
    """Atomically save all pipeline artifacts and complete the assistant message."""
    fields = ("search_results", "scraped_content", "report", "feedback")
    if any(key not in result or result[key] is None for key in fields):
        raise ValueError("Expected search_results, scraped_content, report and feedback")
    artifacts = [_artifact(result[key]) for key in fields]
    if not isinstance(result["report"], str):
        raise ValueError("Pipeline report must be text")

    with repository_connection(write=True) as conn:
        run = _get(conn, user_id, run_id)
        if run["status"] not in {"pending", "running"}:
            raise ConflictError("Research run has already finished")
        conn.execute(
            """UPDATE research_runs SET search_results = ?, scraped_content = ?,
               report = ?, feedback = ?, status = 'completed', completed_at = ?
               WHERE id = ?""", (*artifacts, utc_now(), run["id"]),
        )
        _update_assistant(conn, user_id, run["message_id"], "completed",
                          result["report"] if assistant_content is None else assistant_content,
                          metadata)
        return _get(conn, user_id, run["id"])


def fail_research_run(user_id: str, run_id: UUID | str, *,
                      interrupted: bool = False,
                      assistant_content: str | None = None,
                      metadata: dict | None = None) -> dict:
    """Mark both run and associated response failed/interrupted atomically."""
    status = "interrupted" if interrupted else "failed"
    with repository_connection(write=True) as conn:
        run = _get(conn, user_id, run_id)
        if run["status"] not in {"pending", "running"}:
            raise ConflictError("Research run has already finished")
        conn.execute(
            "UPDATE research_runs SET status = ?, completed_at = ? WHERE id = ?",
            (status, utc_now(), run["id"]),
        )
        _update_assistant(conn, user_id, run["message_id"], status,
                          assistant_content, metadata)
        return _get(conn, user_id, run["id"])
