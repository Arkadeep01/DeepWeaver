"""Run on development DB only. Mock model and signed JWT tests; optional Gemini stream."""
import argparse
import json
import os
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import patch
from uuid import uuid4

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))


def check(condition, label):
    if not condition:
        raise AssertionError(label)
    print("[PASS]", label, flush=True)


def events(response):
    response.raise_for_status()
    assert response.headers["content-type"].startswith("text/event-stream")
    return [(line[7:], json.loads(data[6:]))
            for part in response.text.split("\n\n")
            if part.startswith("event: ")
            for line, data in [part.splitlines()]]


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
    from backend.repositories import conversation_repository as c, message_repository as m, research_repository as r
    from backend.schemas.conversation import ConversationCreate
    from backend.schemas.message import MessageCreate
    from backend.services.qa_adapter import stream_scoped_question
    from backend.database.recover_interrupted import recover
    import jwt
    from cryptography.hazmat.primitives.asymmetric import rsa
    from types import SimpleNamespace

    owner = os.getenv("DEEPWEAVER_OWNER_ID", "local-user").strip()
    token = os.getenv("DEEPWEAVER_API_TOKEN", "")
    check(len(token) >= 32 and bool(owner), "Development token configured")
    fixtures = []
    model_calls = []

    def thread(who):
        row = c.create_conversation(who, ConversationCreate(title="Fasttrack diagnostic " + uuid4().hex[:8], memory_window=10))
        fixtures.append((who, row.id))
        return row.id

    def seed(who, cid):
        _, assistant, _ = m.begin_turn(who, cid, MessageCreate(content="seed", request_id=uuid4()))
        run = r.create_research_run(who, assistant.id, "Seed report")
        return r.complete_research_run(who, run["id"], {
            "search_results": [], "scraped_content": [], "report": "The diagnostic project code is ORCHID.",
            "feedback": "Diagnostic feedback",
        })

    def streamed(question, context):
        model_calls.append(question)
        yield "OR"
        if question == "TEST_FAILURE":
            raise RuntimeError("Synthetic failure")
        yield "CHID"

    def payload(rid, text="What is the code?", key=None):
        return {"content": text, "request_id": str(key or uuid4()), "mode": "qa", "research_run_id": rid}

    def old_message(who, cid, research=False, age=90):
        _, assistant, _ = m.begin_turn(who, cid, MessageCreate(content="Interrupted fixture", request_id=uuid4()))
        run = r.create_research_run(who, assistant.id, "Interrupted fixture") if research else None
        if not research:
            m.update_assistant_message(who, assistant.id, "streaming", content="partial")
        at = (datetime.now(timezone.utc) - timedelta(minutes=age)).strftime("%Y-%m-%d %H:%M:%S.%f")
        with c.repository_connection(write=True) as conn:
            conn.execute("UPDATE messages SET updated_at=? WHERE id=?", (at, str(assistant.id)))
        return assistant.id, run

    try:
        with patch.dict(os.environ, {"DEEPWEAVER_AUTH_MODE": "local", "DEEPWEAVER_ENV": "development",
                                    "DEEPWEAVER_CORS_ORIGINS": "http://localhost:3000"}):
            cid = thread(owner)
            run = seed(owner, cid)
            foreign_owner = "fixture-" + uuid4().hex
            foreign_cid = thread(foreign_owner)
            foreign = seed(foreign_owner, foreign_cid)
            base = f"/api/conversations/{cid}/messages"
            headers = {"Authorization": "Bearer " + token}
            with patch("backend.services.conversation_service.run_research",
                       side_effect=AssertionError("Unexpected research call")) as spy:
                with TestClient(create_app(answerer=lambda q, ctx: "ORCHID", stream_answerer=streamed), headers=headers) as client:
                    pre = client.options(base + "/stream", headers={"Origin": "http://localhost:3000",
                        "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "Authorization,Content-Type"})
                    check(pre.status_code == 200 and pre.headers["access-control-allow-origin"] == "http://localhost:3000", "CORS allowed origin")
                    bad_pre = client.options(base + "/stream", headers={"Origin": "https://not-allowed.example",
                        "Access-Control-Request-Method": "POST"})
                    check(bad_pre.status_code == 400, "CORS disallowed origin")
                    check(client.post(base + "/stream", json=payload(foreign["id"])).status_code == 404, "Foreign report rejected before SSE")
                    check(client.post(base + "/stream", json=payload(None)).status_code == 422, "Missing report rejected before SSE")
                    body = payload(run["id"])
                    result = events(client.post(base + "/stream", json=body))
                    check([x[0] for x in result] == ["start", "delta", "delta", "done"], "SSE event order")
                    check("".join(d["text"] for kind, d in result if kind == "delta") == "ORCHID", "Actual chunks forwarded")
                    done = result[-1][1]
                    aid = done["assistant_message"]["id"]
                    check(done["created"] and done["research_run"] is None and done["assistant_message"]["status"] == "completed", "Completed result persisted before done")
                    check(client.get(base + "/" + aid).json() == done["assistant_message"], "GET matches final SSE response")
                    dup = events(client.post(base + "/stream", json=body))
                    check([x[0] for x in dup] == ["start", "done"] and not dup[-1][1]["created"] and len(model_calls) == 1, "Duplicate SSE does not invoke model")
                    failed = events(client.post(base + "/stream", json=payload(run["id"], "TEST_FAILURE")))
                    check(failed[-1][0] == "error" and failed[-1][1]["status"] == 502, "SSE provider failure")
                    saved = client.get(base + "?limit=100").json()["items"][-1]
                    check(saved["status"] == "failed" and saved["content"] == "OR", "Partial output persisted on failure")
                    normal = client.post(base, json=payload(run["id"], "Normal Q&A"))
                    check(normal.status_code == 201 and normal.json()["assistant_message"]["content"] == "ORCHID", "Existing synchronous endpoint still works")
                    check(not spy.called, "No Q&A research invocation")
                if args.live_ai:
                    with TestClient(create_app(stream_answerer=stream_scoped_question), headers=headers) as client:
                        actual = events(client.post(base + "/stream", json=payload(run["id"], "Answer with the diagnostic project code only.")))
                        check(actual[-1][0] == "done" and "ORCHID" in actual[-1][1]["assistant_message"]["content"].upper(), "Live provider SSE")
                        check(any(kind == "delta" for kind, _ in actual), "Live streamed text")
                    check(not spy.called, "Live SSE did not invoke research")
        # RSA signed JWTs, with the network key fetch replaced by a fixture key.
        issuer = "https://auth.example.test/"
        aud = "https://deepweaver.example.test/api"
        scope = "deepweaver:access"
        key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
        now = datetime.now(timezone.utc)
        def sign(sub="alice", **extra):
            claims = {"sub": sub, "iss": issuer, "aud": aud, "iat": now, "exp": now + timedelta(minutes=10), "scope": scope}
            return jwt.encode({**claims, **extra}, key, algorithm="RS256", headers={"kid": "test-key"})
        env = {"DEEPWEAVER_AUTH_MODE": "jwt", "DEEPWEAVER_ENV": "production",
               "DEEPWEAVER_JWT_ISSUER": issuer, "DEEPWEAVER_JWKS_URL": issuer + "jwks",
               "DEEPWEAVER_JWT_AUDIENCE": aud, "DEEPWEAVER_JWT_SCOPE": scope}
        with patch.dict(os.environ, env), patch("jwt.PyJWKClient.get_signing_key_from_jwt", return_value=SimpleNamespace(key=key.public_key())):
            with TestClient(create_app()) as client:
                def auth(t): return {"Authorization": "Bearer " + t}
                target = "/api/conversations"
                check(client.get(target).status_code == 401, "JWT missing token")
                check(client.get(target, headers=auth(token)).status_code == 401, "Local token disabled in production")
                for bad in [sign(aud="wrong"), sign(iss="https://other.example.test/"), sign(exp=now-timedelta(seconds=10)),
                            jwt.encode({"sub": "alice", "iss": issuer, "aud": aud, "iat": now, "exp": now+timedelta(minutes=5), "scope": scope}, "x"*32, algorithm="HS256", headers={"kid": "test-key"}),
                            jwt.encode({"sub": "alice", "iss": issuer, "aud": aud, "iat": now, "exp": now+timedelta(minutes=5), "scope": scope}, rsa.generate_private_key(public_exponent=65537,key_size=2048), algorithm="RS256",headers={"kid":"test-key"})]:
                    check(client.get(target, headers=auth(bad)).status_code == 401, "JWT invalid claim/signature/algorithm rejected")
                check(client.get(target, headers=auth(sign(scope="other"))).status_code == 403, "JWT scope required")
                alice, bob = sign(), sign("bob")
                result = client.post(target, json={"title": "JWT diagnostic "+uuid4().hex[:8]}, headers=auth(alice))
                check(result.status_code == 201, "JWT signed access token accepted")
                import hashlib
                alice_owner = "jwt:" + hashlib.sha256((issuer+"\0alice").encode()).hexdigest()
                fixtures.append((alice_owner, result.json()["id"]))
                one = target + "/" + result.json()["id"]
                check(client.get(one, headers=auth(alice)).status_code == 200, "JWT stable owner")
                check(client.get(one, headers=auth(bob)).status_code == 404, "JWT different subject isolated")
                check(client.delete(one, headers=auth(bob)).status_code == 404, "JWT cross-owner deletion rejected")
        with patch.dict(os.environ, {"DEEPWEAVER_ENV":"production","DEEPWEAVER_AUTH_MODE":"local"}):
            try:
                create_app()
            except RuntimeError:
                print("[PASS] Production refuses local authentication")
            else:
                raise AssertionError("Production local authentication accepted")

        recovery_owner = "recovery-fixture-" + uuid4().hex
        stale_qa, _ = old_message(recovery_owner, thread(recovery_owner))
        stale_research, oldrun = old_message(recovery_owner, thread(recovery_owner), research=True)
        fresh, _ = old_message(recovery_owner, thread(recovery_owner), age=0)
        untouched, _ = old_message(foreign_owner, thread(foreign_owner))
        preview = recover(owner_id=recovery_owner)
        check(preview == {"assistant_messages":2,"research_runs":1,"applied":False}, "Recovery dry run selects only stale scoped fixtures")
        check(m.get_message(recovery_owner, stale_qa).status.value == "streaming", "Dry run makes no changes")
        applied = recover(owner_id=recovery_owner, apply=True)
        check(applied["assistant_messages"] == 2 and applied["research_runs"] == 1, "Recovery applies transaction")
        partial = m.get_message(recovery_owner, stale_qa)
        check(partial.status.value == "interrupted" and partial.content == "partial", "Recovery preserves partial response")
        check(m.get_message(recovery_owner, stale_research).status.value == "interrupted" and r.get_research_run(recovery_owner, oldrun["id"])["status"] == "interrupted", "Research run and assistant recovered atomically")
        check(m.get_message(recovery_owner, fresh).status.value == "streaming" and m.get_message(foreign_owner, untouched).status.value == "streaming", "Fresh and other-owner turns unchanged")
        check(recover(owner_id=recovery_owner, apply=True)["assistant_messages"] == 0, "Recovery idempotent")
        check(m.begin_turn(recovery_owner, partial.conversation_id, MessageCreate(content="Retry", request_id=uuid4()))[2], "Recovered conversation accepts new turn")
        print("[SUCCESS] Fasttrack checks passed")
    finally:
        # Test cleanup finalizes only fixture active states, then deletes fixture threads.
        for who, cid in reversed(fixtures):
            with c.repository_connection(write=True) as conn:
                conn.execute("UPDATE research_runs SET status='interrupted' WHERE message_id IN (SELECT id FROM messages WHERE conversation_id=?) AND status IN ('pending','running')", (str(cid),))
                conn.execute("UPDATE messages SET status='interrupted' WHERE conversation_id=? AND status IN ('pending','streaming')", (str(cid),))
            c.delete_conversation(who, cid)


if __name__ == "__main__":
    main()
