"""All settings come from environment variables (backend/.env locally, Render dashboard in production)."""
import os
from dataclasses import dataclass
from functools import lru_cache

from dotenv import load_dotenv

load_dotenv()


def _int(name: str, default: int) -> int:
    try:
        return int(os.getenv(name, default))
    except ValueError:
        return default


def _float(name: str, default: float) -> float:
    try:
        return float(os.getenv(name, default))
    except ValueError:
        return default


@dataclass(frozen=True)
class Settings:
    supabase_url: str
    supabase_service_role_key: str
    allowed_origins: tuple
    storage_bucket: str
    max_image_bytes: int
    ai_timeout_seconds: int
    ai_max_concurrency: int
    ai_max_pending: int
    min_match_score: float
    notify_min_score: float
    max_candidates: int
    max_claim_attempts: int
    signed_url_ttl: int
    rate_ai: int
    rate_write: int
    rate_read: int


@lru_cache
def get_settings() -> Settings:
    origins = tuple(
        o.strip().rstrip("/")
        for o in os.getenv("ALLOWED_ORIGINS", "http://localhost:5173").split(",")
        if o.strip()
    )
    return Settings(
        supabase_url=os.getenv("SUPABASE_URL", "").strip(),
        supabase_service_role_key=os.getenv("SUPABASE_SERVICE_ROLE_KEY", "").strip(),
        allowed_origins=origins,
        storage_bucket=os.getenv("STORAGE_BUCKET", "item-images"),
        max_image_bytes=_int("MAX_IMAGE_BYTES", 5 * 1024 * 1024),
        ai_timeout_seconds=_int("AI_TIMEOUT_SECONDS", 45),
        ai_max_concurrency=_int("AI_MAX_CONCURRENCY", 4),
        ai_max_pending=_int("AI_MAX_PENDING", 20),
        min_match_score=_float("MIN_MATCH_SCORE", 40),
        notify_min_score=_float("NOTIFY_MIN_SCORE", 50),
        max_candidates=_int("MAX_CANDIDATES", 15),
        max_claim_attempts=_int("MAX_CLAIM_ATTEMPTS", 3),
        signed_url_ttl=_int("SIGNED_URL_TTL", 3600),
        rate_ai=_int("RATE_LIMIT_AI_PER_MIN", 10),
        rate_write=_int("RATE_LIMIT_WRITE_PER_MIN", 30),
        rate_read=_int("RATE_LIMIT_READ_PER_MIN", 120),
    )
