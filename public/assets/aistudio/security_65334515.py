"""Authentication: the frontend sends the Supabase access token as
    Authorization: Bearer <token>
We ask Supabase Auth to verify it (works for any JWT signing setup), then load the
user's role from public.profiles. Results are cached for 30 s to keep requests fast."""
import hashlib
import logging
import threading
import time

from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel

from db import first, get_db
from errors import AppError

log = logging.getLogger("lfd.auth")
_bearer = HTTPBearer(auto_error=False)

_CACHE_TTL = 30.0
_CACHE_MAX = 2000
_cache: dict = {}
_cache_lock = threading.Lock()


class User(BaseModel):
    id: str
    email: str | None = None
    role: str = "user"


def _cache_get(key: str):
    with _cache_lock:
        hit = _cache.get(key)
        if hit and hit[0] > time.monotonic():
            return hit[1]
        _cache.pop(key, None)
    return None


def _cache_put(key: str, user: User) -> None:
    with _cache_lock:
        if len(_cache) >= _CACHE_MAX:
            _cache.clear()
        _cache[key] = (time.monotonic() + _CACHE_TTL, user)


def verify_token(token: str) -> User:
    key = hashlib.sha256(token.encode()).hexdigest()
    cached = _cache_get(key)
    if cached:
        return cached

    db = get_db()
    try:
        res = db.auth.get_user(token)
        sb_user = res.user if res else None
    except Exception:  # invalid / expired token, or Supabase unreachable
        sb_user = None
    if not sb_user:
        raise AppError(401, "invalid_token", "Your session is invalid or expired. Please log in again.")

    profile = first(db.table("profiles").select("id,email,role").eq("id", sb_user.id).limit(1).execute())
    if not profile:  # trigger should have created it; heal if not
        db.table("profiles").upsert(
            {"id": sb_user.id, "email": sb_user.email, "role": "user"}, on_conflict="id"
        ).execute()
        profile = {"id": sb_user.id, "email": sb_user.email, "role": "user"}

    user = User(id=str(sb_user.id), email=sb_user.email, role=profile.get("role") or "user")
    _cache_put(key, user)
    return user


def current_user(creds: HTTPAuthorizationCredentials | None = Depends(_bearer)) -> User:
    if creds is None or not creds.credentials:
        raise AppError(401, "missing_token", "Authorization header with a Bearer token is required.")
    return verify_token(creds.credentials)


def require_admin(user: User = Depends(current_user)) -> User:
    if user.role != "admin":
        raise AppError(403, "admin_only", "This action requires an admin account.")
    return user
