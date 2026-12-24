"""Persist and validate generated API bearer tokens."""
from __future__ import annotations
import hashlib
import secrets
from uuid import uuid4

from backend.database.connection import get_connection
from .conversation_repository import utc_now


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def generate_token_record() -> dict:
    token = secrets.token_urlsafe(48)
    owner_id = str(uuid4())
    token_hash = hash_token(token)
    token_id = str(uuid4())
    now = utc_now()
    conn = get_connection()
    try:
        conn.execute("PRAGMA foreign_keys = ON")
        conn.execute("BEGIN IMMEDIATE")
        try:
            conn.execute(
                """INSERT INTO api_tokens (id, owner_id, token_hash, created_at, is_active)
                   VALUES (?, ?, ?, ?, 1)""",
                (token_id, owner_id, token_hash, now),
            )
            conn.commit()
        except Exception:
            conn.rollback()
            raise
    finally:
        conn.close()
    return {"owner_id": owner_id, "access_token": token, "token_type": "bearer"}


def resolve_active_owner(token: str) -> str | None:
    token_hash = hash_token(token)
    conn = get_connection()
    try:
        conn.execute("PRAGMA foreign_keys = ON")
        row = conn.execute(
            "SELECT owner_id, id FROM api_tokens WHERE token_hash = ? AND is_active = 1",
            (token_hash,),
        ).fetchone()
        if row is None:
            return None
        owner_id, token_id = row[0], row[1]
        try:
            conn.execute("BEGIN IMMEDIATE")
            conn.execute("UPDATE api_tokens SET last_used_at = ? WHERE id = ?", (utc_now(), token_id))
            conn.commit()
        except Exception:
            conn.rollback()
            # Authentication already succeeded; do not fail request on touch.
        return owner_id
    finally:
        conn.close()
