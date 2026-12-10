"""Small in-memory sliding-window rate limiter (per user, per bucket).
Fine for one Render instance. If you scale to several instances, move this to Redis."""
import threading
import time
from collections import defaultdict, deque

from fastapi import Depends

from config import get_settings
from errors import AppError
from security import User, current_user

_hits: dict = defaultdict(deque)
_lock = threading.Lock()
WINDOW = 60.0


def check(key: str, limit: int) -> None:
    now = time.monotonic()
    with _lock:
        q = _hits[key]
        while q and now - q[0] > WINDOW:
            q.popleft()
        if len(q) >= limit:
            retry = max(1, int(WINDOW - (now - q[0])))
            raise AppError(
                429, "rate_limited", "Too many requests. Please slow down.",
                headers={"Retry-After": str(retry)},
            )
        q.append(now)


def limited(bucket: str):
    """Dependency factory: limited('ai') | limited('write') | limited('read')."""

    def dep(user: User = Depends(current_user)) -> User:
        s = get_settings()
        limit = {"ai": s.rate_ai, "write": s.rate_write, "read": s.rate_read}[bucket]
        check(f"{user.id}:{bucket}", limit)
        return user

    return dep


def admin_limited(bucket: str):
    inner = limited(bucket)

    def dep(user: User = Depends(inner)) -> User:
        if user.role != "admin":
            raise AppError(403, "admin_only", "This action requires an admin account.")
        return user

    return dep
