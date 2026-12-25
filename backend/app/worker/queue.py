"""Background jobs, queued in PostgreSQL in the same transaction as the change that needs them."""

from typing import Any

from procrastinate import App, PsycopgConnector
from procrastinate.tasks import Task
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.db import CONNECTION_OPTIONS


def _connector() -> PsycopgConnector:
    url = get_settings().database_url.replace("postgresql+psycopg://", "postgresql://", 1)
    return PsycopgConnector(conninfo=url, kwargs={"options": CONNECTION_OPTIONS})


queue = App(connector=_connector(), import_paths=["app.worker.tasks"])


async def enqueue(db: AsyncSession, task: Task[..., Any, Any], **arguments: Any) -> None:
    """The job exists only if the caller's transaction commits."""
    raw = await (await db.connection()).get_raw_connection()
    await task.configure(connection=raw.driver_connection).defer_async(**arguments)
