"""Rate-limit and abuse guards for public token generation and research load."""
from __future__ import annotations
import os
import time
from threading import BoundedSemaphore, Lock
from fastapi import HTTPException


class RollingWindowLimiter:
    def __init__(self):
        self._lock = Lock()
        self._events: dict[str, list[float]] = {}

    def check(self, key: str, limit: int, window_seconds: int, detail: str) -> None:
        now = time.monotonic()
        with self._lock:
            events = [t for t in self._events.get(key, []) if now - t < window_seconds]
            if len(events) >= limit:
                self._events[key] = events
                raise HTTPException(status_code=429, detail=detail)
            events.append(now)
            self._events[key] = events


_generation_limiter = RollingWindowLimiter()
_user_research_limiter = RollingWindowLimiter()
_research_slots = BoundedSemaphore(max(1, int(os.getenv("DEEPWEAVER_MAX_CONCURRENT_RESEARCH", "4"))))


def _client_ip(request) -> str:
    forwarded = (request.headers.get("x-forwarded-for") or "").split(",")[0].strip()
    if forwarded:
        return forwarded[:128]
    client = request.client.host if request.client else "unknown"
    return (client or "unknown")[:128]


def enforce_token_generation_limit(request) -> None:
    limit = int(os.getenv("DEEPWEAVER_TOKEN_GENERATE_LIMIT", "10"))
    window = int(os.getenv("DEEPWEAVER_TOKEN_GENERATE_WINDOW_SECONDS", "3600"))
    _generation_limiter.check(_client_ip(request), limit, window, "Token generation rate limit exceeded")


def enforce_user_research_limit(user_id: str) -> None:
    limit = int(os.getenv("DEEPWEAVER_RESEARCH_LIMIT", "20"))
    window = int(os.getenv("DEEPWEAVER_RESEARCH_WINDOW_SECONDS", "3600"))
    _user_research_limiter.check(f"research:{user_id}", limit, window, "Research request limit exceeded")


def acquire_research_slot() -> None:
    if not _research_slots.acquire(blocking=False):
        raise HTTPException(status_code=429, detail="Too many active research requests")


def release_research_slot() -> None:
    try:
        _research_slots.release()
    except ValueError:
        pass
