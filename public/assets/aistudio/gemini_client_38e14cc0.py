"""The ONLY place that talks to Google Gemini (and the only place that reads GEMINI_API_KEY).

generate_json() = one call that must return a JSON object, with:
  - a hard overall deadline (so the backend's 45 s timeout is never the first thing to fire)
  - one retry on the main model, then one try on a fallback model
  - tolerant JSON parsing (strips ```json fences)
Raises GeminiError when nothing worked; the backend turns that into a clean HTTP 502.
"""
import json
import logging
import os
import re
import time
from functools import lru_cache

log = logging.getLogger("lfd.gemini")

# Model names change often. Set them in backend/.env; check the current list at
# https://ai.google.dev/gemini-api/docs/models  (verify image support + free-tier limits there).
DEFAULT_MODEL = "gemini-3.6-flash"
DEFAULT_FALLBACK = "gemini-3.5-flash-lite"


class GeminiError(Exception):
    pass


def models() -> list:
    main = os.getenv("GEMINI_MODEL", DEFAULT_MODEL).strip()
    fallback = os.getenv("GEMINI_FALLBACK_MODEL", DEFAULT_FALLBACK).strip()
    return [m for m in dict.fromkeys([main, fallback]) if m]


def is_configured() -> bool:
    return bool(os.getenv("GEMINI_API_KEY", "").strip())


@lru_cache
def _client():
    key = os.getenv("GEMINI_API_KEY", "").strip()
    if not key:
        raise GeminiError("GEMINI_API_KEY is not set in the backend environment.")
    from google import genai  # imported lazily so the rest of the backend works without it
    return genai.Client(api_key=key)


def parse_json(text: str) -> dict:
    if not text:
        raise GeminiError("Gemini returned an empty response (possibly blocked by safety filters).")
    t = text.strip()
    t = re.sub(r"^```(?:json)?\s*|\s*```$", "", t, flags=re.IGNORECASE)
    try:
        data = json.loads(t)
    except json.JSONDecodeError:
        m = re.search(r"\{.*\}", t, flags=re.DOTALL)  # last resort: first {...} block
        if not m:
            raise GeminiError("Gemini did not return JSON.")
        try:
            data = json.loads(m.group(0))
        except json.JSONDecodeError as e:
            raise GeminiError(f"Gemini returned malformed JSON: {e}")
    if not isinstance(data, dict):
        raise GeminiError("Gemini returned JSON that is not an object.")
    return data


def generate_json(prompt: str, schema: dict, *, image_bytes: bytes | None = None,
                  mime_type: str | None = None, system: str | None = None,
                  temperature: float = 0.2, max_tokens: int = 1024) -> dict:
    from google.genai import types

    client = _client()
    total = float(os.getenv("AI_TIMEOUT_SECONDS", "45"))
    deadline = time.monotonic() + max(10.0, total - 6.0)

    contents = []
    if image_bytes is not None:
        contents.append(types.Part.from_bytes(data=image_bytes, mime_type=mime_type or "image/jpeg"))
    contents.append(prompt)

    attempts = []
    names = models()
    for i, name in enumerate(names):
        attempts.append(name)
        if i == 0:
            attempts.append(name)  # one retry on the main model before falling back
    last_error = "no attempt made"

    for n, model in enumerate(attempts):
        remaining = deadline - time.monotonic()
        if remaining < 3:
            break
        try:
            resp = client.models.generate_content(
                model=model,
                contents=contents,
                config=types.GenerateContentConfig(
                    system_instruction=system,
                    temperature=temperature,
                    max_output_tokens=max_tokens,
                    response_mime_type="application/json",
                    response_json_schema=schema,
                    http_options=types.HttpOptions(timeout=int(min(remaining, 25) * 1000)),
                ),
            )
            return parse_json(getattr(resp, "text", None))
        except Exception as e:
            msg = str(e)[:160]
            key = os.getenv("GEMINI_API_KEY", "").strip()
            if key:
                msg = msg.replace(key, "***")  # never let the key reach logs or API responses
            last_error = f"{type(e).__name__}: {msg}"
            log.warning("gemini call failed (model=%s, attempt %d): %s", model, n + 1, last_error)
            time.sleep(0.8)
    raise GeminiError(f"Gemini failed after retries ({last_error}).")
