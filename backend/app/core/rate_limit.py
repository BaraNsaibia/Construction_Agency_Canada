"""Counts attempts in PostgreSQL, in a transaction of its own, so a failed request still counts."""

import hashlib
import math
from datetime import UTC, datetime, timedelta

from sqlalchemy import text

from app.core.db import get_sessionmaker
from app.core.errors import AppError

_HIT = text("""
    INSERT INTO rate_limit_counters (key, window_start) VALUES (:key, :start)
    ON CONFLICT (key, window_start) DO UPDATE SET hits = rate_limit_counters.hits + 1
    RETURNING hits
""")


async def allowed(scope: str, who: str, limit: int, window: timedelta) -> int:
    """Count one attempt. Returns 0 when it is allowed, or the seconds to wait."""
    now, size = datetime.now(UTC).timestamp(), window.total_seconds()
    start = math.floor(now / size) * size
    # Addresses are stored as hashes: this table should not become a list of emails.
    key = f"{scope}:{hashlib.sha256(who.lower().encode()).hexdigest()[:32]}"
    async with get_sessionmaker().begin() as db:
        hits = await db.scalar(_HIT, {"key": key, "start": datetime.fromtimestamp(start, UTC)})
    return 0 if hits <= limit else math.ceil(start + size - now)


async def limit(scope: str, who: str, count: int, window: timedelta) -> None:
    if wait := await allowed(scope, who, count, window):
        raise AppError(
            429,
            "TOO_MANY_ATTEMPTS",
            "Too many attempts. Please wait before trying again.",
            headers={"Retry-After": str(wait)},
        )
