"""Everything people send through the website, in one list."""

from datetime import timedelta
from typing import Any

from sqlalchemy import Text, cast, func, literal, null, or_, select, union_all
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.clock import now
from app.core.db import fetch_page
from app.core.errors import AppError, not_found
from app.core.paging import PageQuery, like
from app.core.rate_limit import limit
from app.modules.audit.service import record
from app.modules.auth.actor import Admin
from app.modules.inbox.models import ContactSubmission, ServiceRequest
from app.modules.inbox.schemas import Inbox, Kind, Message, QuestionInput, RequestInput
from app.modules.users.models import Role, User
from app.modules.website.models import Service
from app.worker.queue import enqueue
from app.worker.tasks import message_email, visitor_receipt

HOUR, DAY = timedelta(hours=1), timedelta(days=1)

R, Q = ServiceRequest, ContactSubmission
_question = literal("Q-") + cast(Q.id, Text)
# Both kinds with the same columns, so that they can be searched, counted and paged as one list.
MESSAGES = union_all(
    select(
        R.reference.label("reference"), literal("REQUEST").label("kind"), R.contact_name.label("name"),
        cast(R.contact_email, Text).label("email"), R.contact_phone.label("phone"), Service.name_en.label("service_en"),
        Service.name_fr.label("service_fr"), R.location.label("location"), R.description.label("message"),
        R.created_at.label("created_at"), R.handled_at.label("handled_at"), R.handled_by.label("handler"),
        R.is_demonstration.label("is_demonstration"),
    ).join(Service, Service.id == R.service_id),
    select(
        _question, literal("QUESTION"), Q.name, cast(Q.email, Text), Q.phone, cast(null(), Text), cast(null(), Text),
        cast(null(), Text), Q.message, Q.created_at, Q.handled_at, Q.handled_by, literal(False),
    ),
).subquery("messages")  # fmt: skip


async def _within_limits(ip: str, email: str) -> None:
    await limit("visitor-form-ip", ip, 10, HOUR)
    await limit("visitor-form", email, 5, DAY)


async def _tell_administrators(db: AsyncSession, reference: str) -> None:
    active = select(User.id).join(Role, Role.id == User.role_id).where(Role.code == "ADMIN", User.is_active)
    for user_id in await db.scalars(active.where(User.password_hash.is_not(None))):
        await enqueue(db, message_email, reference=reference, user_id=user_id)


async def send_request(db: AsyncSession, data: RequestInput, ip: str) -> str:
    await _within_limits(ip, data.contact_email)
    service = await db.scalar(select(Service.id).where(Service.code == data.service, Service.is_active))
    if service is None:
        raise AppError(422, "VALIDATION_FAILED", "Some values are missing or not valid.", {"service": "unknown"})
    row = ServiceRequest(service_id=service, **data.model_dump(exclude={"service", "language"}))
    db.add(row)
    await db.flush()
    await db.refresh(row, ["reference"])
    record(db, "request.created", None, ("request", row.id), ip)
    await _tell_administrators(db, row.reference)
    await enqueue(db, visitor_receipt, request_id=row.id, language=data.language)
    await db.commit()
    return row.reference


async def send_question(db: AsyncSession, data: QuestionInput, ip: str) -> None:
    await _within_limits(ip, data.email)
    row = ContactSubmission(**data.model_dump())
    db.add(row)
    await db.flush()
    record(db, "contact.created", None, ("contact", row.id), ip)
    await _tell_administrators(db, f"Q-{row.id}")
    await db.commit()


def _messages() -> Any:
    return select(MESSAGES, User.full_name.label("handled_by")).outerjoin(User, User.id == MESSAGES.c.handler)


def _out(row: Any) -> Message:
    return Message(**{name: getattr(row, name) for name in Message.model_fields})


async def messages(db: AsyncSession, paging: PageQuery, q: str, kind: Kind | None, handled: bool | None) -> Inbox:
    query, m = _messages(), MESSAGES.c
    if q:
        columns = (m.reference, m.name, m.email, m.phone, m.location, m.message)
        query = query.where(or_(*(column.ilike(like(q)) for column in columns)))
    if kind:
        query = query.where(m.kind == kind)
    if handled is not None:
        query = query.where(m.handled_at.is_not(None) == handled)
    query = query.order_by(m.created_at.desc(), m.reference.desc())
    rows, total = await fetch_page(db, query, paging.page, paging.size)
    waiting = await db.scalar(select(func.count()).select_from(MESSAGES).where(m.handled_at.is_(None)))
    return Inbox(items=[_out(r) for r in rows], page=paging.page, page_size=paging.size, total=total, waiting=waiting)


async def message(db: AsyncSession, reference: str) -> Message:
    row = (await db.execute(_messages().where(MESSAGES.c.reference == reference))).one_or_none()
    if row is None:
        raise not_found()
    return _out(row)


async def set_handled(db: AsyncSession, admin: Admin, reference: str, handled: bool) -> Message:
    query: Any = select(R).where(R.reference == reference)
    if reference.startswith("Q-"):
        query = select(Q).where(Q.id == int(reference[2:]))
    row = await db.scalar(query.with_for_update())
    if row is None:
        raise not_found()
    if (row.handled_at is not None) != handled:
        row.handled_at, row.handled_by = (now(), admin.user_id) if handled else (None, None)
        entity = "contact" if isinstance(row, Q) else "request"
        record(db, f"{entity}.{'handled' if handled else 'reopened'}", admin.user_id, (entity, row.id))
        await db.commit()
    return await message(db, reference)
