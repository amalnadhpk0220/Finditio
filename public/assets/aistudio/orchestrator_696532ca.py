"""
BACKEND <-> AI BRIDGE  (the contract the AI + Agent specialists must fill in)

The backend never talks to Gemini directly. It calls the four functions below.
Each one delegates to a module in backend/agents/ that the AI / Agent specialists write.
Until that module exists, the function raises AINotReady and the API returns HTTP 501
(or, for claim review, falls back to manual admin review).

CONTRACT (inputs/outputs are plain dicts so nothing here depends on Gemini):

agents/image_detective.py
    analyze(image_bytes: bytes, mime_type: str) -> dict
        e.g. {"category": "backpack", "colors": ["black","red"], "features": ["zipper","logo"],
              "brand": null, "condition": "worn", "summary": "..."}
        Must be JSON-serialisable. Stored as-is in reports.ai_attributes.

agents/matching_detective.py
    score_pair(lost: dict, found: dict) -> dict
        `lost` / `found` are PUBLIC report dicts: id, item_name, category, description,
        location, event_time (ISO str), ai_attributes. They never contain secrets.
        returns {"score": float 0-100, "explanation": str, "breakdown": {...}}

agents/verification_detective.py
    generate_questions(lost: dict, found: dict, secret_details: str | None) -> list[str]
        3-5 questions. Must NOT reveal the secret answers inside the questions.
    review_claim(questions: list[str], answers: list[str], secret_details: str | None) -> dict
        returns {"consistent": bool | None, "flags": [str], "summary": str}
        This is ADVICE for the admin, never a final decision.
"""
import importlib
import logging
import os
import threading
from concurrent.futures import ThreadPoolExecutor
from concurrent.futures import TimeoutError as FutureTimeout

from config import get_settings
from errors import AppError

log = logging.getLogger("lfd.ai")


class AINotReady(Exception):
    """The agent module for this step has not been written / its dependency is missing."""


_settings = get_settings()
_pool = ThreadPoolExecutor(max_workers=max(1, _settings.ai_max_concurrency), thread_name_prefix="ai")
_pending = 0
_pending_lock = threading.Lock()


def _load(module: str, func: str):
    try:
        mod = importlib.import_module(f"agents.{module}")
        return getattr(mod, func)
    except (ImportError, AttributeError) as e:
        raise AINotReady(f"agents.{module}.{func} is not available: {e}") from e


def _run(module: str, func: str, *args, **kwargs):
    """Run an agent function with a worker limit, a queue limit and a timeout."""
    global _pending
    fn = _load(module, func)
    s = get_settings()
    with _pending_lock:
        if _pending >= s.ai_max_pending:
            raise AppError(503, "ai_busy", "The AI is busy right now. Please try again in a few seconds.",
                           headers={"Retry-After": "5"})
        _pending += 1
    try:
        future = _pool.submit(fn, *args, **kwargs)
        try:
            return future.result(timeout=s.ai_timeout_seconds)
        except FutureTimeout:
            future.cancel()
            raise AppError(504, "ai_timeout", "The AI took too long to respond. Please try again.")
    except (AppError, AINotReady):
        raise
    except Exception as e:  # agent code crashed (bad API key, quota, parse error...)
        log.exception("agent %s.%s failed", module, func)
        if isinstance(e, ValueError):  # agent says the INPUT is unusable (e.g. no item in photo)
            raise AppError(422, "ai_unusable_input", str(e)[:200]) from e
        if type(e).__name__ == "GeminiError":  # our own sanitised message
            raise AppError(502, "ai_failed", str(e)[:200]) from e
        raise AppError(502, "ai_failed", f"The AI step failed: {type(e).__name__}.") from e
    finally:
        with _pending_lock:
            _pending -= 1


def _not_ready_to_http(e: AINotReady) -> AppError:
    return AppError(501, "ai_not_implemented", str(e))


# ------------------------------------------------------------------ public API
def analyze_image(image_bytes: bytes, mime_type: str) -> dict:
    try:
        out = _run("image_detective", "analyze", image_bytes, mime_type)
    except AINotReady as e:
        raise _not_ready_to_http(e)
    if not isinstance(out, dict):
        raise AppError(502, "ai_bad_output", "Image analysis returned an unexpected format.")
    return out


def score_pair(lost: dict, found: dict) -> dict:
    try:
        out = _run("matching_detective", "score_pair", lost, found)
    except AINotReady as e:
        raise _not_ready_to_http(e)
    try:
        score = float(out["score"])
    except (TypeError, KeyError, ValueError):
        raise AppError(502, "ai_bad_output", "Matching returned an unexpected format.")
    return {
        "score": max(0.0, min(100.0, score)),
        "explanation": str(out.get("explanation") or "")[:2000],
        "breakdown": out.get("breakdown") if isinstance(out.get("breakdown"), dict) else {},
    }


def generate_questions(lost: dict, found: dict, secret_details: str | None) -> list:
    try:
        out = _run("verification_detective", "generate_questions", lost, found, secret_details)
    except AINotReady as e:
        raise _not_ready_to_http(e)
    if not isinstance(out, list) or not out or not all(isinstance(q, str) and q.strip() for q in out):
        raise AppError(502, "ai_bad_output", "Question generation returned an unexpected format.")
    return [q.strip()[:300] for q in out[:6]]


def review_claim(questions: list, answers: list, secret_details: str | None) -> dict:
    """Never raises for 'AI unavailable': a claim must still reach the admin."""
    try:
        out = _run("verification_detective", "review_claim", questions, answers, secret_details)
        if not isinstance(out, dict):
            raise ValueError("not a dict")
        return {
            "status": "reviewed",
            "consistent": out.get("consistent"),
            "flags": [str(f)[:200] for f in (out.get("flags") or [])][:10],
            "summary": str(out.get("summary") or "")[:1000],
        }
    except (AINotReady, AppError, ValueError) as e:
        log.warning("claim AI review unavailable: %s", e)
        return {"status": "unavailable", "consistent": None, "flags": [],
                "summary": "Automatic review was unavailable; please review the answers manually."}


def ai_status() -> dict:
    """For /health: which agent modules import cleanly, and is a Gemini key set?"""
    modules = {
        "image_detective": "analyze",
        "matching_detective": "score_pair",
        "verification_detective": "generate_questions",
    }
    ready = {}
    for m, f in modules.items():
        try:
            _load(m, f)
            ready[m] = True
        except AINotReady:
            ready[m] = False
    return {"agents": ready, "gemini_key_set": bool(os.getenv("GEMINI_API_KEY"))}
