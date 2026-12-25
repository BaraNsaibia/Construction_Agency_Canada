from fastapi import APIRouter

from app.core.db import Db
from app.modules.analytics import service
from app.modules.analytics.service import Overview
from app.modules.auth.actor import StaffOnly

router = APIRouter(prefix="/analytics", tags=["Analytics, staff"])


@router.get("/overview")
async def overview(db: Db, actor: StaffOnly) -> Overview:
    """The figures of the overview page, counted in the database for what this person may see."""
    return await service.overview(db, actor)
