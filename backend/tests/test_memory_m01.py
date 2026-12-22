"""Live contextual recall. Creates a NEW fixture and retains it for M05."""
from uuid import uuid4
from pathlib import Path
from test_common import API, QUESTION, FOLLOWUP, check, configure, parser, require_flags, validate_turn, verify_saved, save_json, ROOT


def main():
    p = parser(__doc__, live=True, writes=True)
    p.add_argument("--state", type=Path, default=ROOT / "backend" / "tests" / "test-output" / "memory-fixture.json")
    args = p.parse_args()
    require_flags(args, live=True, writes=True)
    if args.state.exists():
        raise SystemExit(f"State already exists: {args.state}. Choose a new --state path; existing fixtures are not overwritten.")
    configure()
    api = API(args.base_url)
    fixture = api.create("DeepWeaver Memory Test " + uuid4().hex[:8])
    cid = fixture["id"]
    print("NEW FIXTURE:", cid, flush=True)
    api.request("PATCH", f"/api/conversations/{cid}/memory", body={"memory_window": 5})
    try:
        first = validate_turn(api.submit(cid, QUESTION), cid, QUESTION)
        verify_saved(api, cid, *first)
        second = validate_turn(api.submit(cid, FOLLOWUP), cid, FOLLOWUP)
        topic = second[2]["topic"].lower()
        check("rag" in topic or "retrieval-augmented generation" in topic, "M01 follow-up references RAG")
        check("citation" in topic and "retrieval" in topic, "M01 follow-up intent preserved")
        page = verify_saved(api, cid, *second)
        check(page["total"] == 4, "M01 four persisted messages")
        state = {"conversation_id": cid, "title": fixture["title"],
                 "run_ids": [first[2]["id"], second[2]["id"]],
                 "message_ids": [first[0]["id"], first[1]["id"], second[0]["id"], second[1]["id"]]}
        save_json(args.state, state)
        print("Resolved topic:", second[2]["topic"])
        print("[SUCCESS] M01; fixture retained for M05:", args.state)
    except BaseException:
        print(f"[WARNING] Fixture retained for diagnosis: {cid}")
        raise


if __name__ == "__main__":
    main()
