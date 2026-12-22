"""Memory window, exclusions, order, default and custom UTF-8 byte budgets."""
import json
from uuid import uuid4
from test_common import configure, parser, require_flags, check
from test_fixtures import fixture_scope


def main():
    args = parser(__doc__, writes=True).parse_args()
    require_flags(args, writes=True)
    configure()
    from backend.repositories.conversation_repository import update_memory_settings
    from backend.schemas.conversation import MemorySettingsUpdate
    from backend.services.memory_service import build_memory
    owner = f"m02-{uuid4()}"
    seq = lambda m: [item["sequence"] for item in m.history]
    with fixture_scope() as fixtures:
        cid = fixtures.create(owner, "M02 diagnostic").id
        fixtures.turn(owner, cid, "First question", "First answer")
        fixtures.turn(owner, cid, "Second question", status="failed")
        fixtures.turn(owner, cid, "Third question", "Detailed research response. " * 600)
        current, _ = fixtures.turn(owner, cid, "Current question", status="pending")
        def memory(**kwargs):
            return build_memory(owner, cid, **kwargs)
        check(seq(memory(before_sequence=current.sequence, history_budget_bytes=100000)) == [1,2,3,5,6], "M02-A five completed previous messages")
        check(seq(memory(history_budget_bytes=100000)) == [2,3,5,6,7], "M02-B failed/pending excluded")
        update_memory_settings(owner, cid, MemorySettingsUpdate(memory_window=2))
        check(seq(memory(before_sequence=current.sequence, history_budget_bytes=100000)) == [5,6], "M02-C window of two")
        for budget in (12000, 256):
            m = memory(before_sequence=current.sequence, history_budget_bytes=budget)
            actual = len(json.dumps(list(m.history), ensure_ascii=False, separators=(",", ":")).encode("utf-8"))
            check(actual == m.history_bytes <= budget, f"M02 budget {budget} enforced")
            check(m.truncated and seq(m) == [6], f"M02 budget {budget} retains truncated latest message")
    print("[SUCCESS] M02 passed")


if __name__ == "__main__":
    main()
