"""Tells open browsers that something of theirs changed. Carries topics only, never content."""

import asyncio
import contextlib
import json
import logging
from collections import defaultdict
from collections.abc import AsyncIterator

import psycopg

from app.core.config import get_settings
from app.core.errors import AppError

log = logging.getLogger("corbel.live")
CHANNEL = "corbel_live"
MOST_PER_PERSON = 20


class Hub:
    def __init__(self) -> None:
        self._listeners: dict[int, set[asyncio.Queue[str]]] = defaultdict(set)
        self._staff: set[int] = set()

    async def listen(self) -> None:
        """One database connection for the whole process. Reconnects for as long as the process lives."""
        url = get_settings().database_url.replace("postgresql+psycopg://", "postgresql://", 1)
        while True:
            try:
                async with await psycopg.AsyncConnection.connect(url, autocommit=True) as connection:
                    await connection.execute(f"LISTEN {CHANNEL}")
                    # Whatever happened while nobody listened is covered by one refresh.
                    self._send_all("everything")
                    async for event in connection.notifies():
                        data = json.loads(event.payload)
                        for user_id in list(self._staff) if data.get("staff") else [data["user"]]:
                            self.send(user_id, data["topic"] or "everything")
            except psycopg.OperationalError:
                log.warning("Lost the live connection to the database. Trying again.")
            await asyncio.sleep(3)

    def send(self, user_id: int, topic: str) -> None:
        for queue in self._listeners.get(user_id, ()):
            # A browser that stopped reading gets no more than a few topics; it refreshes when it returns.
            with contextlib.suppress(asyncio.QueueFull):
                queue.put_nowait(topic)

    def _send_all(self, topic: str) -> None:
        for user_id in list(self._listeners):
            self.send(user_id, topic)

    def require_room(self, user_id: int) -> None:
        if len(self._listeners.get(user_id, ())) >= MOST_PER_PERSON:
            raise AppError(429, "TOO_MANY_WINDOWS", "Too many windows are open.")

    @contextlib.asynccontextmanager
    async def subscribe(self, user_id: int, staff: bool) -> AsyncIterator[asyncio.Queue[str]]:
        queue: asyncio.Queue[str] = asyncio.Queue(maxsize=20)
        self._listeners[user_id].add(queue)
        if staff:
            self._staff.add(user_id)
        try:
            yield queue
        finally:
            self._listeners[user_id].discard(queue)
            if not self._listeners[user_id]:
                del self._listeners[user_id]
                self._staff.discard(user_id)


hub = Hub()
