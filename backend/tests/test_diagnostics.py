"""Non-destructive diagnostics and opt-in pipeline/persistence probes."""
import argparse
import json
import os
import traceback
from pathlib import Path
from uuid import uuid4
from test_common import API, QUESTION, FOLLOWUP, ARTIFACTS, configure, check, require_flags, parser
from test_fixtures import fixture_scope


def main():
    p = parser(__doc__, live=True, writes=True)
    p.add_argument("probe", choices=["auth", "database", "messages", "lookup", "pipeline", "persistence"])
    p.add_argument("--conversation-id")
    p.add_argument("--request-id")
    args = p.parse_args()
    require_flags(args, live=args.probe == "pipeline", writes=args.probe == "persistence")
    configure()
    owner = os.getenv("DEEPWEAVER_OWNER_ID", "local-user").strip()
    if args.probe == "auth":
        api = API(args.base_url)
        print("Token length:", len(api.token))
        check(api.get("/api/health", auth=False)["status"] == "ok", "Server reachable")
        api.request("GET", "/api/health/db", auth=False, expected=401)
        check(api.get("/api/health/db")["database"] == "turso", "Bearer and Turso health")
    elif args.probe == "database":
        from backend.database.connection import get_connection
        conn = get_connection()
        try:
            check(conn.execute("SELECT 1").fetchone()[0] == 1, "Turso connection")
            names = {r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()}
            check({"conversations","messages","research_runs"}.issubset(names), "Required tables present")
        finally:
            conn.close()
    elif args.probe == "messages":
        if not args.conversation_id:
            p.error("--conversation-id required")
        api = API(args.base_url)
        data = api.get(f"/api/conversations/{args.conversation_id}/messages?limit=100&offset=0")
        print("Total:", data["total"], "Retrieved:", len(data["items"]))
        for m in data["items"]:
            print(json.dumps({**{k:m[k] for k in ("id","sequence","role","status","request_id")},
                              "content_length":len(m["content"])}, ensure_ascii=False))
        if args.request_id:
            print("Request present:", any(m["request_id"] == args.request_id for m in data["items"]))
    elif args.probe == "lookup":
        if not args.request_id:
            p.error("--request-id required")
        from backend.repositories.conversation_repository import repository_connection
        with repository_connection() as conn:
            rows = conn.execute("""SELECT c.id,c.title,m.id,m.sequence,m.role,m.status,m.request_id,
                length(m.content),r.id,r.topic,r.status FROM messages m
                JOIN conversations c ON c.id=m.conversation_id LEFT JOIN research_runs r ON r.message_id=m.id
                WHERE c.user_id=? AND (m.request_id=? OR EXISTS (
                    SELECT 1 FROM messages u WHERE u.conversation_id=m.conversation_id
                    AND u.request_id=m.request_id AND u.role='user' AND u.content=?))
                ORDER BY c.id,m.sequence""", (owner,args.request_id,FOLLOWUP)).fetchall()
        print("Matching records:",len(rows))
        for row in rows:
            print(row)
    elif args.probe == "pipeline":
        from backend.src.pipeline import run_research_pipeline
        result = run_research_pipeline(QUESTION)
        check(isinstance(result,dict), "Pipeline returns dictionary")
        for key in ARTIFACTS:
            check(key in result and result[key] is not None, f"{key} present")
            val = result[key]
            text = val if isinstance(val,str) else json.dumps(val,ensure_ascii=False,allow_nan=False)
            print(key,type(val).__name__,len(text))
        check(isinstance(result["report"],str) and bool(result["report"].strip()),"Nonempty text report")
    else:
        from langchain_core.messages import AIMessage
        from backend.repositories import research_repository as r, message_repository as m
        raw = {"search_results":[{"type":"text","text":"Sample search"}],
               "scraped_content":[{"type":"text","text":"Sample scraped"}],
               "report":AIMessage(content="Sample report. " * 600).text,
               "feedback":AIMessage(content="Sample feedback.").text}
        normalized = {k:v.encode("utf-8").decode("utf-8") if isinstance(v,str) else v for k,v in raw.items()}
        synthetic_owner = f"persist-probe-{uuid4()}"
        outcomes = []
        for label, result in [("raw",raw),("normalized",normalized)]:
            try:
                with fixture_scope() as fixtures:
                    cid = fixtures.create(synthetic_owner,"Persistence "+label).id
                    _, assistant = fixtures.turn(synthetic_owner,cid,"Persistence diagnostic",status="pending")
                    run = r.create_research_run(synthetic_owner,assistant.id,"Persistence diagnostic")
                    completed = r.complete_research_run(synthetic_owner,run["id"],result)
                    saved = m.get_message(synthetic_owner,assistant.id)
                    check(completed["status"] == saved.status.value == "completed" and saved.content == str(result["report"]),f"{label} persistence")
                outcomes.append(True)
            except Exception as exc:
                outcomes.append(False)
                print(label,"FAILED:",type(exc).__name__)
                for frame in traceback.extract_tb(exc.__traceback__):
                    print(Path(frame.filename).name,frame.lineno,frame.name)
        check(all(outcomes),"Both persistence probes passed")


if __name__ == "__main__":
    main()
