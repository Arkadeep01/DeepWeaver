"""Persist fingerprints before/after an actual manual FastAPI restart."""
import json
import os
from pathlib import Path
from dataclasses import asdict
from test_common import API, check, configure, parser, digest, save_json, ROOT


def main():
    p = parser(__doc__)
    p.add_argument("phase", choices=["before", "after"])
    p.add_argument("--state", type=Path, default=ROOT / "backend" / "tests" / "test-output" / "memory-fixture.json")
    p.add_argument("--baseline", type=Path, default=ROOT / "backend" / "tests" / "test-output" / "m05-baseline.json")
    args = p.parse_args()
    configure()
    from backend.services.memory_service import build_memory
    fixture = json.loads(args.state.read_text(encoding="utf-8"))
    api = API(args.base_url)
    cid = fixture["conversation_id"]
    path = f"/api/conversations/{cid}"
    conversation = api.get(path)
    check(conversation["memory_enabled"] and conversation["memory_window"] == 5 and conversation["memory_scope"] == "thread", "Conversation settings preserved")
    page = api.get(path + "/messages?limit=100&offset=0")
    messages = page["items"]
    check(page["total"] == len(messages) == 4 and [m["sequence"] for m in messages] == [1,2,3,4] and all(m["status"] == "completed" for m in messages), "Four completed messages in order")
    check([m["id"] for m in messages] == fixture["message_ids"], "Same fixture messages")
    runs = [api.get(path + f"/research-runs/{rid}") for rid in fixture["run_ids"]]
    check(len(runs) == 2 and all(r["status"] == "completed" and r["report"] for r in runs), "Two completed research runs")
    context = build_memory(os.getenv("DEEPWEAVER_OWNER_ID", "local-user").strip(), cid)
    check(context.enabled and 0 < len(context.history) <= 5 and context.history_bytes <= 12000, "Bounded memory reconstructed")
    snapshot = {"conversation_id":cid, "conversation":digest(conversation), "messages":digest(messages),
                "research_runs":digest(runs), "memory":digest(asdict(context))}
    print("Messages:",len(messages),"Runs:",len(runs),"Memory messages:",len(context.history),"Bytes:",context.history_bytes,"Truncated:",context.truncated)
    print(json.dumps(snapshot, indent=2))
    if args.phase == "before":
        if args.baseline.exists():
            raise SystemExit("Baseline exists; use a fresh --baseline path, or remove it deliberately.")
        save_json(args.baseline, snapshot)
        print("[OK] Baseline saved. Stop and restart FastAPI, then run phase after.")
    else:
        baseline = json.loads(args.baseline.read_text(encoding="utf-8"))
        check(snapshot == baseline, "All fingerprints match baseline")
        print("[SUCCESS] M05 passed, assuming the required manual server restart was performed.")


if __name__ == "__main__":
    main()
