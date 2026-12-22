"""Memory toggle, resolver bypass and preserved history; no model calls."""
import json
from uuid import uuid4
from test_common import configure, parser, require_flags, check
from test_fixtures import fixture_scope


def main():
    args = parser(__doc__, writes=True).parse_args()
    require_flags(args, writes=True)
    configure()
    from backend.repositories import conversation_repository as c, message_repository as m
    from backend.schemas.conversation import MemorySettingsUpdate
    from backend.services.memory_service import build_memory
    from backend.services.context_adapter import resolve_query
    owner = f"m03-{uuid4()}"
    calls = []
    question = "What are its limitations?"
    resolved = "What are the limitations of vector search?"
    def resolver(prompt):
        payload = json.loads(prompt[-1][1])
        calls.append(payload)
        check(payload["current_question"] == question and len(payload["previous_messages"]) == 2 and "vector search" in payload["previous_messages"][0]["content"].lower(), "Resolver receives expected history")
        return json.dumps({"status":"resolved", "query":resolved})
    with fixture_scope() as fixtures:
        cid = fixtures.create(owner, "M03 diagnostic").id
        fixtures.turn(owner, cid, "Explain vector search.", "Vector search uses semantic similarity.")
        saved = m.list_messages(owner, cid).items
        context = build_memory(owner, cid)
        check(context.enabled and len(context.history) == 2, "M03-A enabled history")
        check(resolve_query(question, context, resolver=resolver).query == resolved and len(calls) == 1, "M03-A resolver ran")
        c.update_memory_settings(owner, cid, MemorySettingsUpdate(memory_enabled=False))
        context = build_memory(owner, cid)
        check(not context.enabled and not context.history and context.history_bytes == 2, "M03-B disabled history")
        check(resolve_query(question, context, resolver=resolver).query == question and len(calls) == 1, "M03-B resolver bypassed")
        check(m.list_messages(owner, cid).items == saved, "M03-B stored history unchanged")
        c.update_memory_settings(owner, cid, MemorySettingsUpdate(memory_enabled=True))
        context = build_memory(owner, cid)
        check(context.enabled and len(context.history) == 2, "M03-C restored history")
        check(resolve_query(question, context, resolver=resolver).query == resolved and len(calls) == 2, "M03-C resolver restored")
    print("[SUCCESS] M03 passed")


if __name__ == "__main__":
    main()
