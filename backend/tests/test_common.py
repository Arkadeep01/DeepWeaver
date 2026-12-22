"""Shared local test helpers. No credentials are printed or stored."""
from __future__ import annotations
import argparse
import hashlib
import json
import os
import sys
from dataclasses import dataclass
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import urlsplit
from urllib.request import Request, build_opener, HTTPRedirectHandler
from uuid import uuid4

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
QUESTION = "Explain the advantages and limitations of retrieval-augmented generation (RAG) in AI research assistants."
FOLLOWUP = "How can its retrieval bottlenecks be mitigated to improve citation reliability?"
ARTIFACTS = ("search_results", "scraped_content", "report", "feedback")


def configure():
    from dotenv import load_dotenv
    env = ROOT / "backend" / ".env"
    if not env.is_file():
        raise RuntimeError(f"Missing {env}; extract tests into the Deep Weaver project root.")
    load_dotenv(env, override=True)


def check(condition, label):
    if not condition:
        raise AssertionError(label)
    print(f"[PASS] {label}", flush=True)


def parser(description, *, live=False, writes=False):
    p = argparse.ArgumentParser(description=description)
    p.add_argument("--base-url", default="http://127.0.0.1:8010")
    if live:
        p.add_argument("--live-ai", action="store_true",
                       help="Allow actual Gemini/search requests and API quota use.")
    if writes:
        p.add_argument("--allow-db-writes", action="store_true",
                       help="Allow creation and cleanup of newly created test data.")
    return p


def require_flags(args, *, live=False, writes=False):
    if live and not args.live_ai:
        raise SystemExit("Explicit --live-ai required (uses provider quota).")
    if writes and not args.allow_db_writes:
        raise SystemExit("Explicit --allow-db-writes required for temporary test fixtures.")


@dataclass
class Result:
    status: int
    headers: object
    content: bytes

    def json(self):
        return json.loads(self.content)


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


class API:
    def __init__(self, base_url):
        url = urlsplit(base_url)
        if (url.scheme != "http" or url.hostname not in {"127.0.0.1", "localhost", "::1"}
                or url.username or url.password or url.path not in ("", "/")
                or url.query or url.fragment):
            raise ValueError("Tests only send credentials to a local HTTP server.")
        self.base = base_url.rstrip("/")
        self.opener = build_opener(NoRedirect())
        self.token = os.getenv("DEEPWEAVER_API_TOKEN", "")
        if len(self.token) < 32:
            raise RuntimeError("Set DEEPWEAVER_API_TOKEN in backend/.env.")

    def request(self, method, path, *, body=None, expected=200, auth=True):
        headers = {"Accept": "*/*"}
        if auth:
            headers["Authorization"] = "Bearer " + self.token
        if body is not None:
            headers["Content-Type"] = "application/json"
        request = Request(self.base + path, method=method, headers=headers,
                          data=None if body is None else json.dumps(body).encode("utf-8"))
        # Never automatically retry POST, even on timeout.
        try:
            with self.opener.open(request, timeout=900) as response:
                result = Result(response.status, response.headers, response.read())
        except HTTPError as error:
            result = Result(error.code, error.headers, error.read())
        allowed = (expected,) if isinstance(expected, int) else expected
        if result.status not in allowed:
            raise AssertionError(f"{method} {path}: HTTP {result.status}; expected {allowed}. Check local server logs.")
        return result

    def get(self, path, **kwargs):
        return self.request("GET", path, **kwargs).json()

    def create(self, title):
        return self.request("POST", "/api/conversations", expected=201, body={
            "title": title, "scope": {}, "memory_enabled": True,
            "memory_window": 10, "memory_scope": "thread",
            "summarize_history": False,
        }).json()

    def submit(self, cid, question, request_id=None, expected=201):
        body = {"content": question, "request_id": request_id or str(uuid4()),
                "mode": "research", "research_run_id": None}
        return self.request("POST", f"/api/conversations/{cid}/messages",
                            body=body, expected=expected).json()


def validate_turn(response, cid, question):
    user, assistant, run = (response["user_message"], response["assistant_message"],
                            response["research_run"])
    check(response["created"] is True, "New request created")
    check(user["conversation_id"] == assistant["conversation_id"] == cid, "Correct conversation")
    check(user["role"] == "user" and assistant["role"] == "assistant", "Correct roles")
    check(user["content"] == question, "Original question preserved")
    check(user["status"] == assistant["status"] == "completed", "Both messages completed")
    check(run is not None and run["status"] == "completed", "Research run completed")
    check(run["message_id"] == assistant["id"], "Run linked to assistant")
    check(bool(run["report"]) and assistant["content"] == run["report"], "Report persisted in response")
    check(all(run[k] is not None for k in ARTIFACTS), "All artifact fields returned")
    return user, assistant, run


def verify_saved(api, cid, user, assistant, run):
    path = f"/api/conversations/{cid}"
    page = api.get(path + "/messages?limit=100&offset=0")
    indexed = {m["id"]: m for m in page["items"]}
    check(indexed.get(user["id"]) == user and indexed.get(assistant["id"]) == assistant,
          "Separate GET matches both message records")
    check(api.get(path + f"/research-runs/{run['id']}") == run,
          "Separate GET matches research artifacts")
    return page


def digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, ensure_ascii=False,
                                     separators=(",", ":"), default=str).encode()).hexdigest()


def save_json(path, data):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
