"""Same-owner thread isolation, cross-owner denial and empty-thread behavior."""
import json
from uuid import uuid4
from test_common import configure, parser, require_flags, check
from test_fixtures import fixture_scope


def main():
    args = parser(__doc__, writes=True).parse_args()
    require_flags(args, writes=True)
    configure()
    from backend.repositories.conversation_repository import NotFoundError
    from backend.repositories.message_repository import list_messages
    from backend.services.memory_service import build_memory
    from backend.services.context_adapter import resolve_query
    owner_a, owner_b = f"m04-a-{uuid4()}", f"m04-b-{uuid4()}"
    markers = ["AI_CONTEXT", "QUANTUM_CONTEXT", "CYBER_CONTEXT"]
    def denied(fn, label):
        try:
            fn()
        except NotFoundError:
            check(True, label)
        else:
            raise AssertionError(label)
    with fixture_scope() as fixtures:
        populated = []
        for owner, marker in zip((owner_a, owner_a, owner_b), markers):
            thread = fixtures.create(owner, "M04 " + marker, scope={"topic_marker":marker})
            fixtures.turn(owner, thread.id, f"Explain {marker}", f"Research response concerning {marker}")
            populated.append((owner, thread.id, marker))
        empty = fixtures.create(owner_a, "M04 empty")
        for owner, cid, marker in populated:
            memory = build_memory(owner, cid)
            serialized = json.dumps(list(memory.history))
            check(len(memory.history) == 2 and memory.conversation_id == cid, f"{marker}: correct thread/count")
            check(marker in serialized and all(other not in serialized for other in markers if other != marker), f"{marker}: isolated messages")
            check(memory.scope == {"topic_marker":marker}, f"{marker}: isolated scope")
            def resolver(prompt):
                history = json.dumps(json.loads(prompt[-1][1])["previous_messages"])
                check(marker in history and all(other not in history for other in markers if other != marker), f"{marker}: resolver isolated")
                return json.dumps({"status":"resolved", "query":marker})
            check(resolve_query("What are its limitations?", memory, resolver=resolver).query == marker, "Resolver result")
        denied(lambda: build_memory(owner_a, populated[2][1]), "Owner A cannot read owner B memory")
        denied(lambda: build_memory(owner_b, populated[0][1]), "Owner B cannot read owner A memory")
        denied(lambda: list_messages(owner_a, populated[2][1]), "Owner A cannot read owner B messages")
        context = build_memory(owner_a, empty.id)
        check(not context.history and context.scope == {}, "New thread contains no inherited memory")
        def forbidden(_):
            raise AssertionError("Resolver invoked for empty history")
        check(resolve_query("What are its limitations?", context, resolver=forbidden).query == "What are its limitations?", "Empty thread bypasses resolver")
    print("[SUCCESS] M04 passed")


if __name__ == "__main__":
    main()
