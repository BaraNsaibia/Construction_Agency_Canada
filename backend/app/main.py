"""The API application."""

import logging

from fastapi import APIRouter, FastAPI
from sqlalchemy import text

from app.core import errors
from app.core.config import get_settings
from app.core.db import Db
from app.core.guard import RequestGuard
from app.modules.auth.router import router as auth
from app.modules.inbox import router as inbox
from app.modules.website.router import router as website

DOCS = "/api/docs"


def create_app() -> FastAPI:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    settings = get_settings()
    documented = not settings.is_online
    app = FastAPI(
        title="Corbel API",
        version="2",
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

    for router in (website, inbox.form, auth, inbox.router):
        api.include_router(router)
    app.include_router(api)
    return app
