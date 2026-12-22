"""Disposable Turso fixtures; never mutate a pre-existing conversation."""
from uuid import uuid4
from contextlib import contextmanager
from test_common import check


class Fixtures:
    def __init__(self):
        self.rows = []

    def create(self, owner, title, window=5, scope=None):
        from backend.repositories import conversation_repository as c
        from backend.schemas.conversation import ConversationCreate
        thread = c.create_conversation(owner, ConversationCreate(
            title=title, memory_enabled=True, memory_window=window,
            memory_scope="thread", summarize_history=False, scope=scope or {}))
        self.rows.append((owner, thread.id))
        return thread

    def turn(self, owner, cid, question, answer="", status="completed"):
        from backend.repositories import message_repository as m
        from backend.schemas.message import MessageCreate
        user, assistant, created = m.begin_turn(owner, cid, MessageCreate(content=question, request_id=uuid4()))
        check(created, "Fresh fixture turn")
        if status != "pending":
            assistant = m.update_assistant_message(owner, assistant.id, status, content=answer)
        return user, assistant

    def cleanup(self):
        from backend.repositories import conversation_repository as c
        failed = []
        for owner, cid in reversed(self.rows):
            try:
                c.delete_conversation(owner, cid)
                print("[OK] Diagnostic conversation removed:", cid)
            except Exception as exc:
                failed.append(str(cid))
                print("[WARNING] Cleanup failed:", cid, type(exc).__name__)
        if failed:
            raise RuntimeError("Cleanup incomplete; see fixture IDs above.")


@contextmanager
def fixture_scope():
    f = Fixtures()
    try:
        yield f
    finally:
        f.cleanup()
