"""Read bounded thread-local memory without modifying the research core."""

import json
from dataclasses import dataclass
from uuid import UUID

from backend.repositories import conversation_repository as conversations
from backend.repositories import message_repository as messages

DEFAULT_HISTORY_BUDGET_BYTES = 12_000
MAX_HISTORY_MESSAGES = 100


@dataclass(frozen=True)
class MemoryContext:
    conversation_id: UUID
    enabled: bool
    history: tuple[dict, ...]
    scope: dict
    truncated: bool
    history_bytes: int


def _encoded_size(items: list[dict]) -> int:
    return len(json.dumps(items, ensure_ascii=False, separators=(",", ":")).encode("utf-8"))


def _fit_latest(item: dict, budget: int) -> dict | None:
    """Keep a prefix of an oversized newest message inside the byte budget."""
    suffix = "\n[History excerpt truncated]"
    if _encoded_size([{**item, "content": suffix}]) > budget:
        return None
    low, high = 0, len(item["content"])
    while low < high:
        mid = (low + high + 1) // 2
        candidate = {**item, "content": item["content"][:mid] + suffix}
        if _encoded_size([candidate]) <= budget:
            low = mid
        else:
            high = mid - 1
    return {**item, "content": item["content"][:low] + suffix}


def build_memory(user_id: str, conversation_id: UUID | str, *,
                 before_sequence: int | None = None,
                 history_budget_bytes: int = DEFAULT_HISTORY_BUDGET_BYTES) -> MemoryContext:
    """Load prior completed messages, excluding the current turn.

    history_budget_bytes bounds serialized UTF-8 history. It is not an exact
    provider token count. The calling model must also respect its full context limit.
    """
    if history_budget_bytes < 2:
        raise ValueError("History budget must be at least 2 bytes")
    if before_sequence is not None and before_sequence < 1:
        raise ValueError("before_sequence must be positive")

    conversation = conversations.get_conversation(user_id, conversation_id)
    if not conversation.memory_enabled:
        return MemoryContext(conversation.id, False, (), conversation.scope, False, 2)

    limit = min(conversation.memory_window or MAX_HISTORY_MESSAGES, MAX_HISTORY_MESSAGES)
    recent = messages.recent_completed_messages(
        user_id, conversation.id, limit=limit, before_sequence=before_sequence,
    )
    selected: list[dict] = []
    truncated = False

    for message in reversed(recent):
        item = {
            "role": message.role.value,
            "content": message.content,
            "sequence": message.sequence,
        }
        candidate = [item, *selected]
        if _encoded_size(candidate) <= history_budget_bytes:
            selected = candidate
            continue

        truncated = True
        if not selected:
            fitted = _fit_latest(item, history_budget_bytes)
            if fitted is not None:
                selected = [fitted]
        break

    # Summarization is intentionally deferred; only actual stored turns are used.
    return MemoryContext(conversation.id, True, tuple(selected),
                         conversation.scope, truncated, _encoded_size(selected))
