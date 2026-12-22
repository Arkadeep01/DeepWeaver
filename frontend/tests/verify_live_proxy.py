"""Run against the local Vite /api proxy and the existing backend. No credentials printed.
Default is read-only. Both flags are required for live AI/write checks.
"""
import argparse
import json
import sys
from pathlib import Path
from uuid import uuid4

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend" / "tests"))
from test_common import API, configure, check, validate_turn, verify_saved

def sse_frames(response):
    check(response.headers["Content-Type"].startswith("text/event-stream"), "SSE content type through Vite")
    output = []
    for block in response.content.decode("utf-8").replace("\r\n", "\n").split("\n\n"):
        event = next((line[6:].strip() for line in block.splitlines() if line.startswith("event:")), None)
        data = "\n".join(line[5:].lstrip(" ") for line in block.splitlines() if line.startswith("data:"))
        if event and data:
            output.append((event, json.loads(data)))
    return output

def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--base-url", default="http://127.0.0.1:5173")
    p.add_argument("--allow-db-writes", action="store_true")
    p.add_argument("--live-ai", action="store_true")
    args = p.parse_args()
    if args.allow_db_writes != args.live_ai:
        p.error("Supply both --allow-db-writes and --live-ai for the isolated live test, or neither.")
    configure()
    api = API(args.base_url)
    check(api.get("/api/health", auth=False)["status"] == "ok", "Vite -> FastAPI health")
    check(api.get("/api/health/db")["status"] == "ok", "Authenticated database health")
    api.request("GET", "/api/conversations", auth=False, expected=401)
    check(isinstance(api.get("/api/conversations?limit=1&offset=0")["items"], list), "Authorized conversation list")
    if not args.live_ai:
        print("[SUCCESS] Read-only frontend proxy checks passed.")
        return

    # Dedicated fixture only. Retain on failure for investigation.
    c = api.create("Frontend proxy verification " + uuid4().hex[:10])
    cid = c["id"]
    prefix = "/api/conversations/" + cid
    print("Disposable conversation:", cid)
    question = "Explain retrieval-augmented generation and citation reliability."
    try:
        turn = api.submit(cid, question)
        user, assistant, run = validate_turn(turn, cid, question)
        verify_saved(api, cid, user, assistant, run)
        rid = run["id"]
        data = {"content":"Summarize the saved report in three points.", "request_id":str(uuid4()), "mode":"qa","research_run_id":rid}
        result = api.request("POST", prefix+"/messages/stream", body=data, expected=200)
        events = sse_frames(result)
        check(events[0][0]=="start" and events[-1][0]=="done", "SSE start and done received")
        done = events[-1][1]
        check(done["assistant_message"]["status"]=="completed" and done["research_run"] is None, "Scoped Q&A completed without a new research run")
        aid = done["assistant_message"]["id"]
        check(api.get(prefix+"/messages/"+aid)==done["assistant_message"], "Persisted SSE answer matches terminal response")
        check(api.get(prefix+"/messages/"+aid+"/research-runs")==[], "Q&A created no research artifact")
        duplicate = sse_frames(api.request("POST",prefix+"/messages/stream",body=data,expected=200))[-1][1]
        check(not duplicate["created"] and duplicate["assistant_message"]["id"]==aid,"Same request ID deduplicated")
        memory = api.request("PATCH",prefix+"/memory",body={"memory_enabled":False,"memory_window":12}).json()
        check(not memory["memory_enabled"] and memory["memory_window"]==12,"Memory updated through Vite")
        for fmt in ("md","txt","docx"):
            r=api.request("GET",prefix+"/export?format="+fmt)
            check(bool(r.content) and fmt in r.headers.get("Content-Disposition",""),"Backend export "+fmt)
        api.request("DELETE",prefix+"/messages",expected=204)
        check(api.get(prefix+"/messages")["total"]==0,"Clear fixture history")
        api.request("DELETE",prefix,expected=204)
        api.request("GET",prefix,expected=404)
        print("[SUCCESS] Live frontend proxy regression passed.")
    except Exception:
        print("Test failed. Inspect the disposable conversation before retrying or deleting:",cid)
        raise

if __name__=="__main__":
    main()
