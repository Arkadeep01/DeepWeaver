"""Live API tests 01–15. Only a fresh test conversation is cleared/deleted."""
import re
from io import BytesIO
from uuid import uuid4
from urllib.parse import urlencode
from zipfile import ZipFile
from xml.etree import ElementTree
from test_common import API, QUESTION, check, configure, parser, require_flags, validate_turn, verify_saved


def main():
    args = parser(__doc__, live=True, writes=True).parse_args()
    require_flags(args, live=True, writes=True)
    configure()
    api = API(args.base_url)
    check(api.get("/api/health", auth=False)["status"] == "ok", "01 server health")
    check(api.get("/api/health/db")["database"] == "turso", "02 authenticated database health")
    api.request("GET", "/api/health/db", auth=False, expected=401)
    check(True, "02 negative authentication check")
    title = f"DeepWeaver API Test {uuid4().hex[:8]}"
    conversation = api.create(title)
    cid = conversation["id"]
    path = f"/api/conversations/{cid}"
    print(f"TEST FIXTURE ID: {cid}", flush=True)
    try:
        check(conversation["title"] == title, "03 create")
        query = urlencode({"archived": "false", "search": title, "limit": 20, "offset": 0})
        page = api.get("/api/conversations?" + query)
        check(any(i["id"] == cid for i in page["items"]) and page["limit"] == 20 and page["offset"] == 0, "04 list/search")
        check(api.get(path) == conversation, "05 retrieve")
        title += " - Renamed"
        renamed = api.request("PATCH", path, body={"title": title}).json()
        check(renamed["id"] == cid and renamed["title"] == title and renamed["created_at"] == conversation["created_at"], "06 rename")
        check(api.get(path) == renamed, "06 persisted rename")
        memory = api.request("PATCH", path + "/memory", body={"memory_enabled": True, "memory_window": 5, "memory_scope": "thread", "summarize_history": False}).json()
        check(memory["memory_window"] == 5 and memory["memory_enabled"] and memory["memory_scope"] == "thread", "07 memory settings")
        check(api.get(path) == memory, "07 persisted memory settings")
        request_id = str(uuid4())
        print(f"08 live research request: {request_id}", flush=True)
        result = api.submit(cid, QUESTION, request_id)
        user, assistant, run = validate_turn(result, cid, QUESTION)
        check(user["request_id"] == assistant["request_id"] == request_id, "08 request IDs")
        duplicate = api.submit(cid, QUESTION, request_id, expected=200)
        check(duplicate["created"] is False and duplicate["user_message"] == user and duplicate["assistant_message"] == assistant and duplicate["research_run"] == run, "08 duplicate request (no new AI execution)")
        page = verify_saved(api, cid, user, assistant, run)
        check(page["total"] == 2 and [m["sequence"] for m in page["items"]] == [1, 2], "09 list messages")
        check(api.get(path + f"/messages/{assistant['id']}") == assistant, "10 retrieve specific message")
        check(api.get(path + f"/messages/{assistant['id']}/research-runs") == [run], "11 list research runs")
        check(api.get(path + f"/research-runs/{run['id']}") == run, "12 retrieve research run")
        content_types = {"md": "text/markdown", "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "txt": "text/plain"}
        for fmt, mime in content_types.items():
            response = api.request("GET", path + f"/export?format={fmt}&include_research_artifacts=true&include_raw_sources=false")
            name = re.sub(r"[^A-Za-z0-9]+", "-", title).strip("-").lower()[:64].rstrip("-") + "." + fmt
            check(response.headers.get("Content-Type", "").split(";")[0] == mime, f"13 {fmt} content type")
            check(response.headers.get("Content-Disposition") == f'attachment; filename="{name}"', f"13 {fmt} corrected filename")
            if fmt == "docx":
                with ZipFile(BytesIO(response.content)) as doc:
                    xml = ElementTree.fromstring(doc.read("word/document.xml"))
                    text = " ".join(xml.itertext())
            else:
                text = response.content.decode("utf-8")
            check(cid in text and QUESTION in text and run["id"] in text and "Critic feedback" in text, f"13 {fmt} contains saved conversation and research")
        cleared = api.request("DELETE", path + "/messages", expected=204)
        check(not cleared.content, "14 clear returned empty body")
        check(api.get(path + "/messages")["total"] == 0 and api.get(path)["memory_window"] == 5, "14 messages removed, conversation retained")
        api.request("GET", path + f"/research-runs/{run['id']}", expected=404)
        check(True, "14 research run inaccessible")
        deleted = api.request("DELETE", path, expected=204)
        check(not deleted.content, "15 delete returned empty body")
        api.request("GET", path, expected=404)
        api.request("GET", path + "/messages", expected=404)
        api.request("DELETE", path, expected=404)
        check(not any(i["id"] == cid for i in api.get("/api/conversations?" + urlencode({"search": title}))["items"]), "15 absent from history")
        print("[SUCCESS] All 15 API tests passed.")
    except BaseException:
        print(f"[WARNING] Fixture may remain for diagnosis: {cid}. No arbitrary conversation was deleted.")
        raise


if __name__ == "__main__":
    main()
