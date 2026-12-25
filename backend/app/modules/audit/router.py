from datetime import datetime
from typing import Any

from fastapi import APIRouter
from pydantic import BaseModel
from sqlalchemy import select

from app.core.db import Db, fetch_page
from app.core.paging import Page, Paging
from app.modules.audit.models import ActivityLog
from app.modules.auth.actor import AdminOnly
from app.modules.users.models import User

router = APIRouter(prefix="/activity", tags=["Activity log, administrators only"])


class ActivityOut(BaseModel):
    id: int
    action: str
    user_name: str | None
    entity_type: str | None
    entity_id: int | None
    changes: dict[str, Any]
    created_at: datetime


@router.get("")
async def activity(db: Db, _: AdminOnly, paging: Paging, action: str | None = None) -> Page[ActivityOut]:
    """Who did what, and when."""
    query = (
        select(ActivityLog, User.full_name)
        .outerjoin(User, User.id == ActivityLog.user_id)
        .order_by(ActivityLog.id.desc())
    )
    if action:
        query = query.where(ActivityLog.action == action)
    rows, total = await fetch_page(db, query, paging.page, paging.size)
    items = [
        ActivityOut(
            id=log.id,
            action=log.action,
            user_name=name,
            entity_type=log.entity_type,
            entity_id=log.entity_id,
            changes=log.changes,
            created_at=log.created_at,
        )
        for log, name in rows
    ]
    return Page(items=items, page=paging.page, page_size=paging.size, total=total)
