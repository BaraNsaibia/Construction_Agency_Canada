"""The API application."""

import asyncio
import contextlib
import importlib
import logging
from collections.abc import AsyncIterator

from fastapi import APIRouter, FastAPI
from sqlalchemy import text

from app.core import errors
from app.core.config import get_settings
from app.core.db import Db
from app.core.guard import RequestGuard
from app.modules.analytics.router import router as analytics
from app.modules.assistant.claude import configured
from app.modules.assistant.router import router as assistant
from app.modules.audit.router import router as activity
from app.modules.auth.router import router as auth
from app.modules.building import router as building
from app.modules.catalog import router as catalog
from app.modules.clients.router import router as clients
from app.modules.complaints import router as complaints
from app.modules.conversations import router as conversations
from app.modules.desk.router import router as desk
from app.modules.documents import router as documents
from app.modules.employees.router import router as employees
from app.modules.notifications.router import router as notifications
from app.modules.projects import router as projects
from app.modules.public.router import router as public
from app.modules.quotations import router as quotations
from app.modules.ratings import router as ratings
from app.modules.records.router import router as records
from app.modules.requests import router as requests
from app.modules.reservations import router as reservations
from app.modules.tasks.router import router as tasks
from app.modules.users.router import router as users
from app.realtime.hub import hub
from app.realtime.router import router as events

DOCS = "/api/docs"


@contextlib.asynccontextmanager
async def running(_: FastAPI) -> AsyncIterator[None]:
    listening = asyncio.create_task(hub.listen())
    if configured():
        # Now, so that the first question does not wait for it.
        await asyncio.to_thread(importlib.import_module, "anthropic")
    yield
    listening.cancel()


def create_app() -> FastAPI:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    settings = get_settings()
    documented = not settings.is_online
    app = FastAPI(
        title="Corbel API",
        version="1",
        lifespan=running,
        docs_url=DOCS if documented else None,
        redoc_url=None,
        openapi_url="/api/openapi.json" if documented else None,
    )
    errors.install(app)
    app.add_middleware(RequestGuard, origins=settings.app_origins, docs_path=DOCS if documented else None)

    api = APIRouter(prefix="/api/v1", responses={"4XX": {"model": errors.ErrorResponse}})

    @api.get("/health", tags=["System"])
    async def health(db: Db) -> dict[str, str]:
        """Whether the API and its database answer."""
        await db.execute(text("SELECT 1"))
        return {"status": "ok"}

    for router in (
        auth,
        public,
        catalog.public,
        projects.portal,
        ratings.portal,
        requests.portal,
        reservations.portal,
        complaints.portal,
        documents.portal,
        quotations.portal,
        conversations.portal,
        building.portal,
        notifications,
        events,
        projects.staff,
        requests.staff,
        quotations.staff,
        documents.staff,
        reservations.staff,
        reservations.calendar,
        complaints.staff,
        ratings.staff,
        conversations.staff,
        tasks,
        building.staff,
        clients,
        employees,
        catalog.staff,
        analytics,
        desk,
        assistant,
        users,
        records,
        activity,
    ):
        api.include_router(router)
    app.include_router(api)
    return app
