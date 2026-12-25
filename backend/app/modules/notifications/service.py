from collections.abc import Iterable
from typing import Literal

from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.clock import now
from app.core.db import fetch_page
from app.core.paging import Page, PageQuery
from app.modules.auth.actor import Actor
from app.modules.notifications.models import Notification
from app.modules.notifications.schemas import NotificationOut
from app.modules.users.models import Role, User
from app.worker.queue import enqueue

Entity = Literal["project", "request", "complaint", "reservation", "contact", "task", "approval"]
Kind = Literal[
    "REQUEST_RECEIVED",
    "REQUEST_STATUS",
    "COMPLAINT_RECEIVED",
    "COMPLAINT_STATUS",
    "RESERVATION_RECEIVED",
    "RESERVATION_CONFIRMED",
    "RESERVATION_REJECTED",
    "RESERVATION_CANCELLED",
    "MESSAGE",
    "NEW_REQUEST",
    "REQUEST_WITHDRAWN",
    "NEW_COMPLAINT",
    "NEW_RESERVATION",
    "CANCELLATION_REQUESTED",
    "CLIENT_CANCELLED",
    "NEW_CONTACT",
    "QUOTATION_ISSUED",
    "QUOTATION_ACCEPTED",
    "QUOTATION_DECLINED",
    "PROJECT_STATUS",
    "PROJECT_UPDATE",
    "PROJECT_ASSIGNED",
    "DOCUMENT_RELEASED",
    "RESERVATION_MOVED",
    "RESERVATION_ASSIGNED",
    "REQUEST_ASSIGNED",
    "TASK_ASSIGNED",
    "TASK_STATUS",
    "TASK_DUE",
    "TASK_LATE",
    "COMPLAINT_ASSIGNED",
    "AI_APPROVAL",
    "AI_APPROVED",
    "AI_REJECTED",
    "NEW_RATING",
    "RATING_PUBLISHED",
]


async def notify(db: AsyncSession, users: Iterable[int], kind: Kind, entity: Entity, key: int, **params: str) -> None:
    """Part of the caller's transaction. Open browsers hear about it, and an email follows, once that commits."""
    from app.worker.tasks import notice_email

    for user in sorted(set(users)):
        # One email per conversation until the person has looked at it.
        waiting = kind == "MESSAGE" and await db.scalar(
            select(Notification.id)
            .where(
                Notification.user_id == user,
                Notification.kind == kind,
                Notification.entity_type == entity,
                Notification.entity_id == key,
                Notification.read_at.is_(None),
            )
            .limit(1)
        )
        row = Notification(user_id=user, kind=kind, entity_type=entity, entity_id=key, params=params)
        db.add(row)
        await db.flush()
        if not waiting:
            await enqueue(db, notice_email, notification_id=row.id)


async def administrators(db: AsyncSession) -> list[int]:
    query = select(User.id).join(Role, Role.id == User.role_id).where(Role.code == "ADMIN", User.is_active)
    return list(await db.scalars(query))


async def list_for(db: AsyncSession, actor: Actor, paging: PageQuery) -> Page[NotificationOut]:
    query = select(Notification).where(Notification.user_id == actor.user_id).order_by(Notification.id.desc())
    rows, total = await fetch_page(db, query, paging.page, paging.size)
    items = [NotificationOut.model_validate(row[0], from_attributes=True) for row in rows]
    return Page(items=items, page=paging.page, page_size=paging.size, total=total)


async def unread(db: AsyncSession, actor: Actor) -> int:
    query = select(func.count()).where(Notification.user_id == actor.user_id, Notification.read_at.is_(None))
    return await db.scalar(query) or 0


async def mark_read(db: AsyncSession, actor: Actor, entity: Entity | None = None, reference: str | None = None) -> None:
    """Everything, or only what concerns one record."""
    query = update(Notification).where(Notification.user_id == actor.user_id, Notification.read_at.is_(None))
    if entity:
        query = query.where(Notification.entity_type == entity)
    if reference:
        query = query.where(Notification.params["reference"].astext == reference)
    await db.execute(query.values(read_at=now()))
    await db.commit()
