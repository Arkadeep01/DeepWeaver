"""Scoped Q&A API integration checks using disposable saved-report fixtures.

Run from the project root with --allow-db-writes. Optional --live-ai invokes
the configured model exactly once; the default uses a deterministic fake.
"""
import argparse
import json
import os
import sys
from pathlib import Path
from unittest.mock import patch
from uuid import uuid4

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))


def check(condition, label):
    if not condition:
        raise AssertionError(label)
    print("[PASS]", label, flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--allow-db-writes", action="store_true")
    parser.add_argument("--live-ai", action="store_true")
    args = parser.parse_args()
    if not args.allow_db_writes:
        parser.error("Explicit --allow-db-writes required")
    from dotenv import load_dotenv
    load_dotenv(ROOT / "backend" / ".env", override=True)
    from fastapi.testclient import TestClient
    from backend.main import create_app
    from backend.repositories import conversation_repository as c
    from backend.repositories import message_repository as m
    from backend.repositories import research_repository as r
    from backend.schemas.conversation import ConversationCreate
    from backend.schemas.message import MessageCreate
    from backend.services.qa_adapter import answer_scoped_question, REPORT_BUDGET_BYTES

    token = os.getenv("DEEPWEAVER_API_TOKEN", "")
    owner = os.getenv("DEEPWEAVER_OWNER_ID", "local-user").strip()
    check(len(token) >= 32 and bool(owner), "Local authorization configured")
    fixtures = []
    captured = []

    def thread(who):
        row = c.create_conversation(who, ConversationCreate(
            title="Scoped Q&A diagnostic " + uuid4().hex[:8], memory_window=100))
        fixtures.append((who, row.id))
        print("Diagnostic conversation:", row.id, flush=True)
        return row.id

    def seed(who, cid, text, fail=False):
        _, assistant, created = m.begin_turn(who, cid, MessageCreate(
            content="Research " + text, request_id=uuid4()))
        assert created
        run = r.create_research_run(who, assistant.id, "Diagnostic report")
        if fail:
            return r.fail_research_run(who, run["id"])
        return r.complete_research_run(who, run["id"], {
            "search_results": [], "scraped_content": [], "report": text,
            "feedback": "Diagnostic feedback",
        })

    def fake_model(prompt):
        payload = json.loads(prompt[-1][1])
        captured.append(payload)
        if payload["current_question"] == "TRIGGER_TEST_FAILURE":
            raise RuntimeError("Synthetic model failure")
        return "Selected report: " + payload["selected_report"]["report"][:100]

    def fake_answerer(question, context):
        return answer_scoped_question(question, context, invoke=fake_model)

    def post(client, cid, text, run=None, request_id=None, mode="qa"):
        return client.post(f"/api/conversations/{cid}/messages", json={
            "content": text, "mode": mode,
            "research_run_id": run, "request_id": str(request_id or uuid4()),
        })

    try:
        cid = thread(owner)
        first = seed(owner, cid, "ALPHA_REPORT_ONLY: the experimental code is ORCHID.")
        second = seed(owner, cid, "BETA_REPORT_ONLY: the experimental code is COBALT.")
        failed = seed(owner, cid, "FAILED_REPORT", fail=True)
        same_owner_other = seed(owner, thread(owner), "OTHER_THREAD_ONLY")
        other = "qa-other-" + uuid4().hex
        foreign_owner = seed(other, thread(other), "OTHER_OWNER_ONLY")
        headers = {"Authorization": "Bearer " + token}
        with patch("backend.services.conversation_service.run_research",
                   side_effect=AssertionError("Research pipeline must not run")) as pipeline_spy:
            with TestClient(create_app(answerer=fake_answerer), headers=headers) as client:
                path = f"/api/conversations/{cid}/messages"
                before = client.get(path).json()["total"]
                for run_id, status in [(None, 422), (str(uuid4()), 404),
                                       (same_owner_other["id"], 404),
                                       (foreign_owner["id"], 404), (failed["id"], 409)]:
                    response = post(client, cid, "Invalid scope", run_id)
                    check(response.status_code == status, f"Invalid scope rejected: {status}")
                check(client.get(path).json()["total"] == before and not captured,
                      "Invalid scope creates no messages or model calls")
                key = uuid4()
                response = post(client, cid, "What is the code?", first["id"], key)
                check(response.status_code == 201, "Q01 new selected-report answer")
                data = response.json()
                assistant = data["assistant_message"]
                check(data["created"] and assistant["status"] == "completed"
                      and "ORCHID" in assistant["content"], "Answer completed")
                check(data["research_run"] is None and assistant["metadata"]["research_run_id"] == first["id"],
                      "No new research run; selected run persisted in metadata")
                check(client.get(path + "/" + assistant["id"]).json() == assistant,
                      "Answer persisted and retrievable")
                check(client.get(path + "/" + assistant["id"] + "/research-runs").json() == [],
                      "No research artifacts attached to Q&A answer")
                check("BETA_REPORT_ONLY" not in json.dumps(captured[-1]) and not captured[-1]["previous_qa_turns"],
                      "Q02 other reports excluded from prompt")
                repeat = post(client, cid, "What is the code?", first["id"], key)
                check(repeat.status_code == 200 and not repeat.json()["created"]
                      and repeat.json()["assistant_message"] == assistant and len(captured) == 1,
                      "Q03 duplicate request returns persisted answer without model call")
                check(post(client, cid, "What is the code?", second["id"], key).status_code == 409,
                      "Same request ID cannot change selected report")
                check(post(client, cid, "What is the code?", None, key, mode="research").status_code == 409,
                      "Same request ID cannot change execution mode")
                check(post(client, cid, "Explain the code from the other report", second["id"]).status_code == 201,
                      "Q04 switch selected report")
                check("ALPHA_REPORT_ONLY" not in json.dumps(captured[-1]), "First report excluded from second scope")
                check(post(client, cid, "Explain its meaning", first["id"]).status_code == 201,
                      "Q05 same-report follow-up")
                history = captured[-1]["previous_qa_turns"]
                check(len(history) == 2 and history[0]["content"] == "What is the code?"
                      and "ORCHID" in history[1]["content"], "Only previous selected-report Q&A pair supplied")
                check("BETA_REPORT_ONLY" not in json.dumps(captured[-1]), "Other report still excluded")
                check(client.patch(f"/api/conversations/{cid}/memory",
                                   json={"memory_enabled": False}).status_code == 200, "Disable memory")
                check(post(client, cid, "Repeat the code", first["id"]).status_code == 201
                      and not captured[-1]["previous_qa_turns"], "Q06 report remains available with memory disabled")
                check(post(client, cid, "TRIGGER_TEST_FAILURE", first["id"]).status_code == 502,
                      "Q07 provider failure returns safe error")
                last = client.get(path + "?limit=100").json()["items"][-1]
                check(last["status"] == "failed" and last["metadata"]["research_run_id"] == first["id"],
                      "Failure state persisted with selected scope")
                check(not pipeline_spy.called, "Research pipeline was never invoked")
            if args.live_ai:
                with TestClient(create_app(answerer=answer_scoped_question), headers=headers) as client:
                    live = post(client, cid, "According to the report, what is the experimental code? Answer with the code only.", first["id"])
                    check(live.status_code == 201 and "ORCHID" in live.json()["assistant_message"]["content"].upper(),
                          "Q08 configured live model answered selected report")
                check(not pipeline_spy.called, "Live Q&A did not invoke research pipeline")
        # Verify truncation and block extraction separately, without database calls.
        from types import SimpleNamespace
        from backend.services.qa_adapter import build_qa_prompt
        context = SimpleNamespace(research_run={"id": "fixture", "status": "completed",
            "report": "é" * REPORT_BUDGET_BYTES, "topic": "Budget check"},
            memory=SimpleNamespace(enabled=False, history=(), truncated=False))
        packed = json.loads(build_qa_prompt("Question", context)[1][1])
        check(packed["selected_report"]["report_truncated"] and
              len(packed["selected_report"]["report"].encode("utf-8")) <= REPORT_BUDGET_BYTES,
              "Q09 UTF-8 report budget")
        check(answer_scoped_question("Question", context,
            invoke=lambda _: SimpleNamespace(content=[{"type": "text", "text": "Block answer"}])) == "Block answer",
            "Model text-block extraction")
        print("[SUCCESS] Scoped Q&A checks passed")
    finally:
        for who, cid in reversed(fixtures):
            c.delete_conversation(who, cid)
            print("[OK] Removed diagnostic conversation:", cid)


if __name__ == "__main__":
    main()
