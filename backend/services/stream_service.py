"""Bridge a persistent synchronous Q&A turn to SSE without blocking the event loop."""
import asyncio
import json
import logging
from queue import Empty, Full, Queue
from threading import BoundedSemaphore, Event, Thread

from backend.repositories.conversation_repository import NotFoundError, ConflictError
from backend.services import conversation_service as service

logger = logging.getLogger(__name__)
# Per-process safety cap; deployment should additionally rate-limit requests.
_slots = BoundedSemaphore(8)


def frame(event, payload):
    return f"event: {event}\ndata: {json.dumps(payload, ensure_ascii=False, separators=(',', ':'))}\n\n"


async def stream_turn(execute):
    """One worker persists the turn. Disconnect detaches delivery, not generation."""
    if not _slots.acquire(blocking=False):
        yield frame("error", {"status": 503, "detail": "Too many active streams"})
        return
    events = Queue(maxsize=32)
    detached = Event()

    def publish(event, payload):
        while not detached.is_set():
            try:
                events.put((event, payload), timeout=0.25)
                return
            except Full:
                continue

    def work():
        try:
            turn = execute(lambda text: publish("delta", {"text": text}))
            status = turn.assistant_message.status.value
            payload = {
                "user_message": turn.user_message.model_dump(mode="json"),
                "assistant_message": turn.assistant_message.model_dump(mode="json"),
                "created": turn.created,
                "research_run": None,
            }
            # "done" means terminal completed, never pending or failed.
            if status == "completed":
                publish("done", payload)
            elif status in {"pending", "streaming"}:
                publish("in_progress", payload)
            else:
                publish("error", {"status": 409, "detail": "Stored turn is not completed",
                                  "turn": payload})
        except NotFoundError:
            publish("error", {"status": 404, "detail": "Resource not found"})
        except ConflictError:
            publish("error", {"status": 409, "detail": "Operation conflicts with current state"})
        except service.TurnExecutionError:
            publish("error", {"status": 502, "detail": "The response could not be completed"})
        except Exception as exc:
            logger.error("Streaming turn failed (%s)", type(exc).__name__)
            publish("error", {"status": 500, "detail": "Internal service error"})
        finally:
            _slots.release()

    worker = Thread(target=work, name="deepweaver-sse", daemon=True)
    try:
        worker.start()
    except BaseException:
        _slots.release()
        raise
    try:
        yield frame("start", {"mode": "qa"})
        while True:
            try:
                event, payload = await asyncio.to_thread(events.get, True, 10)
            except Empty:
                if not worker.is_alive():
                    yield frame("error", {"status": 500, "detail": "Stream ended unexpectedly"})
                    return
                yield ": heartbeat\n\n"
                continue
            yield frame(event, payload)
            if event in {"done", "in_progress", "error"}:
                return
    finally:
        detached.set()
