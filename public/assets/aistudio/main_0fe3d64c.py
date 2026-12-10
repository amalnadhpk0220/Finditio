import logging
import time
import uuid

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

import orchestrator
from config import get_settings
from db import get_db
from errors import AppError
from routes import analyze, claims, matches, notifications, recovery

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
log = logging.getLogger("lfd")

settings = get_settings()
app = FastAPI(title="Lost & Found Detective API", version="1.0.0")

app.add_middleware(GZipMiddleware, minimum_size=1000)
app.add_middleware(
    CORSMiddleware,
    allow_origins=list(settings.allowed_origins),
    allow_origin_regex=r"https://.*\.vercel\.app",  # Vercel preview deployments
    allow_credentials=False,  # we use Bearer tokens, not cookies
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
    expose_headers=["X-Request-ID", "Retry-After"],
)


@app.middleware("http")
async def request_context(request: Request, call_next):
    rid = request.headers.get("x-request-id") or uuid.uuid4().hex[:12]
    request.state.request_id = rid
    start = time.perf_counter()
    try:
        response = await call_next(request)
    except Exception:  # last-resort guard: never leak a stack trace
        log.exception("unhandled error rid=%s %s %s", rid, request.method, request.url.path)
        response = JSONResponse(
            status_code=500,
            content={"error": {"code": "internal_error", "message": "Something went wrong on our side.",
                               "request_id": rid}},
        )
    ms = (time.perf_counter() - start) * 1000
    response.headers["X-Request-ID"] = rid
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Cache-Control"] = "no-store"
    if request.url.path != "/health":
        log.info("rid=%s %s %s -> %s %.0fms", rid, request.method, request.url.path, response.status_code, ms)
    return response


def _err(request: Request, status: int, code: str, message: str, headers: dict | None = None):
    return JSONResponse(
        status_code=status, headers=headers or {},
        content={"error": {"code": code, "message": message,
                           "request_id": getattr(request.state, "request_id", None)}},
    )


@app.exception_handler(AppError)
async def app_error_handler(request: Request, exc: AppError):
    return _err(request, exc.status, exc.code, exc.message, exc.headers)


@app.exception_handler(RequestValidationError)
async def validation_handler(request: Request, exc: RequestValidationError):
    first = exc.errors()[0] if exc.errors() else {}
    where = ".".join(str(p) for p in first.get("loc", []) if p not in ("body", "query", "path"))
    msg = first.get("msg", "Invalid input.")
    return _err(request, 422, "validation_error", f"{where}: {msg}" if where else msg)


@app.exception_handler(StarletteHTTPException)
async def http_handler(request: Request, exc: StarletteHTTPException):
    code = {404: "not_found", 405: "method_not_allowed"}.get(exc.status_code, "http_error")
    return _err(request, exc.status_code, code, str(exc.detail))


@app.get("/health", tags=["health"])
def health(deep: bool = False):
    """Light by default (Render health check). ?deep=true also pings the database -
    point UptimeRobot at it every 5 min: it stops Render sleeping AND Supabase pausing."""
    out = {"status": "ok", "version": app.version, "ai": orchestrator.ai_status()}
    if deep:
        try:
            get_db().table("profiles").select("id").limit(1).execute()
            out["database"] = "ok"
        except Exception as e:
            out["status"] = "degraded"
            out["database"] = f"error: {type(e).__name__}"
            return JSONResponse(status_code=503, content=out)
    return out


for r in (analyze.router, matches.router, claims.router, notifications.router, recovery.router):
    app.include_router(r)
