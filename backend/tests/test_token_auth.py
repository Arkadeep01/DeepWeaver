"""Targeted tests for dynamic bearer token generation and isolation."""
import os
import sys
from uuid import uuid4
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

def check(cond, label):
    if not cond:
        raise AssertionError(label)
    print("[PASS]", label, flush=True)


def main():
    from dotenv import load_dotenv
    load_dotenv(ROOT / "backend" / ".env", override=True)
    os.environ["DEEPWEAVER_AUTH_MODE"] = "local"
    os.environ["DEEPWEAVER_ENV"] = "development"
    os.environ["DEEPWEAVER_CORS_ORIGINS"] = "http://localhost:3000"
    os.environ["DEEPWEAVER_TOKEN_GENERATE_LIMIT"] = "100"
    os.environ["DEEPWEAVER_TOKEN_GENERATE_WINDOW_SECONDS"] = "3600"

    from fastapi.testclient import TestClient
    from backend.main import create_app
    from backend.database.connection import get_connection
    from backend.repositories.token_repository import hash_token
    from backend.repositories import conversation_repository as conv_repo
    from backend.schemas.conversation import ConversationCreate

    static = os.environ["DEEPWEAVER_API_TOKEN"]
    static_owner = os.getenv("DEEPWEAVER_OWNER_ID", "local-user")
    created_token_ids = []
    created_conversation_ids = []

    app = create_app(answerer=lambda q, ctx: "ok", stream_answerer=None)
    with TestClient(app) as client:
        r = client.post("/api/auth/generate-token")
        check(r.status_code == 201, "generate token without auth")
        body = r.json()
        token_a = body["access_token"]
        owner_a = body["owner_id"]
        check(body["token_type"] == "bearer" and len(token_a) >= 40, "token response shape")
        check(r.headers.get("cache-control") == "no-store", "no-store on token generation")

        r2 = client.post("/api/auth/generate-token")
        check(r2.status_code == 201, "generate second token")
        body2 = r2.json()
        token_b = body2["access_token"]
        owner_b = body2["owner_id"]
        check(token_a != token_b and owner_a != owner_b, "different tokens and owner IDs")

        # DB stores hash only
        conn = get_connection()
        try:
            row = conn.execute("SELECT token_hash, is_active FROM api_tokens WHERE owner_id=?", (owner_a,)).fetchone()
            check(row is not None, "token record exists")
            check(row[0] == hash_token(token_a) and row[0] != token_a, "only token hash persisted")
            check(row[1] == 1, "token active")
            rowb = conn.execute("SELECT id FROM api_tokens WHERE owner_id=?", (owner_b,)).fetchone()
            created_token_ids.extend([])
        finally:
            conn.close()

        # auth using generated token
        h_a = {"Authorization": f"Bearer {token_a}"}
        h_b = {"Authorization": f"Bearer {token_b}"}
        h_s = {"Authorization": f"Bearer {static}"}
        check(client.get("/api/health/db", headers=h_a).status_code == 200, "generated token authenticates")
        check(client.get("/api/health/db", headers=h_s).status_code == 200, "static token still authenticates")
        check(client.get("/api/health/db", headers={"Authorization": "Bearer invalid-token-value-xxxxxxxxxxxxxxxx"}).status_code == 401, "invalid token rejected")

        # isolation
        ca = client.post("/api/conversations", headers=h_a, json={"title": f"iso-a-{uuid4().hex[:6]}"})
        check(ca.status_code == 201, "user A creates conversation")
        conv_a = ca.json()["id"]
        created_conversation_ids.append((owner_a, conv_a))
        cb = client.post("/api/conversations", headers=h_b, json={"title": f"iso-b-{uuid4().hex[:6]}"})
        conv_b = cb.json()["id"]
        created_conversation_ids.append((owner_b, conv_b))

        check(client.get(f"/api/conversations/{conv_a}", headers=h_b).status_code == 404, "user B cannot read user A conversation")
        check(client.get(f"/api/conversations/{conv_a}", headers=h_a).status_code == 200, "user A can read own conversation")
        check(client.patch(f"/api/conversations/{conv_a}", headers=h_b, json={"title":"x"}).status_code == 404, "user B cannot modify user A conversation")
        check(client.get(f"/api/conversations/{conv_a}/export?format=md", headers=h_b).status_code == 404, "user B cannot export user A conversation")
        check(client.get(f"/api/conversations/{conv_a}/messages", headers=h_b).status_code == 404, "user B cannot list user A messages")

        # static owner not same as generated owner
        check(client.get(f"/api/conversations/{conv_a}", headers=h_s).status_code == 404, "static owner cannot read generated user's conversation")

        # revocation
        conn = get_connection()
        try:
            conn.execute("BEGIN IMMEDIATE")
            conn.execute("UPDATE api_tokens SET is_active=0 WHERE owner_id=?", (owner_b,))
            conn.commit()
        finally:
            conn.close()
        check(client.get("/api/health/db", headers=h_b).status_code == 401, "revoked token rejected")

        os.environ["DEEPWEAVER_AUTH_MODE"] = "bearer"
        bearer_app = create_app(answerer=lambda q, ctx: "ok", stream_answerer=None)
        with TestClient(bearer_app) as bearer_client:
            check(bearer_client.get("/api/health").status_code == 200, "bearer mode public health")
            gc = bearer_client.post("/api/auth/generate-token")
            check(gc.status_code == 201, "bearer mode public token generation")
            owner_c = gc.json()["owner_id"]
            h_c = {"Authorization": f"Bearer {gc.json()['access_token']}"}
            check(bearer_client.get("/api/health/db", headers=h_s).status_code == 200, "bearer mode static token authenticates")
            check(bearer_client.get("/api/health/db", headers=h_c).status_code == 200, "bearer mode generated token authenticates")
            check(bearer_client.get("/api/health/db", headers={"Authorization": "Bearer invalid-token-value-xxxxxxxxxxxxxxxx"}).status_code == 401, "bearer mode invalid token rejected")

        # rate limit
        os.environ["DEEPWEAVER_TOKEN_GENERATE_LIMIT"] = "1"
        os.environ["DEEPWEAVER_TOKEN_GENERATE_WINDOW_SECONDS"] = "3600"
        # need fresh app/limiter state; easiest to call limiter directly
        from backend.security.limits import RollingWindowLimiter
        lim = RollingWindowLimiter()
        class R: 
            headers={}
            client=type("C",(),{"host":"9.9.9.9"})()
        lim.check("9.9.9.9",1,3600,"Token generation rate limit exceeded")
        try:
            lim.check("9.9.9.9",1,3600,"Token generation rate limit exceeded")
            check(False, "rate limiter should block")
        except Exception as e:
            check(getattr(e, 'status_code', None)==429, "rate limit returns 429")

    # cleanup created fixtures
    conn = get_connection()
    try:
        conn.execute("PRAGMA foreign_keys = ON")
        conn.execute("BEGIN IMMEDIATE")
        for owner_id, cid in created_conversation_ids:
            conn.execute("DELETE FROM conversations WHERE id=? AND user_id=?", (cid, owner_id))
        conn.execute("DELETE FROM api_tokens WHERE owner_id IN (?,?,?)", (owner_a, owner_b, owner_c))
        conn.commit()
    finally:
        conn.close()
    print("[SUCCESS] dynamic bearer token tests passed")


if __name__ == "__main__":
    main()
