"""Single shared Supabase client using the SERVICE ROLE key (bypasses RLS).
That is why every route below must check ownership/admin itself."""
import threading

from supabase import Client, create_client
from supabase.lib.client_options import SyncClientOptions

from config import get_settings
from errors import AppError

_client: Client | None = None
_lock = threading.Lock()


def get_db() -> Client:
    global _client
    if _client is None:
        with _lock:
            if _client is None:
                s = get_settings()
                if not s.supabase_url or not s.supabase_service_role_key:
                    raise AppError(
                        500, "config_missing",
                        "Server is missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.",
                    )
                _client = create_client(
                    s.supabase_url,
                    s.supabase_service_role_key,
                    options=SyncClientOptions(
                        postgrest_client_timeout=15,
                        storage_client_timeout=20,
                        auto_refresh_token=False,
                        persist_session=False,
                    ),
                )
    return _client


def first(response):
    """Return the first row of a supabase response, or None."""
    data = getattr(response, "data", None) or []
    return data[0] if data else None
