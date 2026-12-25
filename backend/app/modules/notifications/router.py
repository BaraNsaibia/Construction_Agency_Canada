from fastapi import APIRouter

from app.core.db import Db
from app.core.paging import Page, Paging
from app.modules.auth.actor import SignedIn
from app.modules.notifications import service
from app.modules.notifications.schemas import NotificationOut, ReadInput, Unread

router = APIRouter(prefix="/notifications", tags=["Notifications"])


@router.get("")
async def notifications(db: Db, actor: SignedIn, paging: Paging) -> Page[NotificationOut]:
    """One's own notifications."""
    return await service.list_for(db, actor, paging)


@router.get("/unread")
async def unread(db: Db, actor: SignedIn) -> Unread:
    """How many are unread."""
    return Unread(count=await service.unread(db, actor))


@router.post("/read", status_code=204)
async def read(data: ReadInput, db: Db, actor: SignedIn) -> None:
    """Marks some or all as read."""
    await service.mark_read(db, actor, data.entity, data.reference)
