from datetime import timedelta
from typing import Any

from sqlalchemy import case, func, or_, select
from sqlalchemy.dialects.postgresql import distinct_on
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError
from app.core.rate_limit import limit
from app.modules.auth.actor import Actor
from app.modules.complaints.models import Complaint
from app.modules.conversations.models import Message
from app.modules.conversations.schemas import MessageOut, Thread
from app.modules.conversations.subjects import Kind, find, staff_for
from app.modules.notifications.models import Notification
from app.modules.notifications.service import notify
from app.modules.projects.models import Project
from app.modules.projects.policy import visible_to
from app.modules.requests import service as requests
from app.modules.requests.models import ServiceRequest
from app.modules.users.models import User

CLOSED = {"complaint": {"CLOSED"}, "request": {"CANCELLED"}, "project": set[str]()}


def _out(message: Message, author: User, actor: Actor) -> MessageOut:
    return MessageOut(
        id=message.id,
        mine=message.author_id == actor.user_id,
        from_team=author.role.code != "CLIENT",
        author=author.full_name,
        body=message.body,
        created_at=message.created_at,
    )


async def list_messages(db: AsyncSession, actor: Actor, kind: Kind, reference: str) -> list[MessageOut]:
    """The latest 200, oldest first."""
    subject = await find(db, actor, kind, reference)
    query = (
        select(Message, User)
        .join(User, User.id == Message.author_id)
        .filter_by(**{f"{kind}_id": subject.id})
        .order_by(Message.id.desc())
        .limit(200)
    )
    return [_out(message, author, actor) for message, author in reversed((await db.execute(query)).all())]


async def post(db: AsyncSession, actor: Actor, kind: Kind, reference: str, body: str) -> MessageOut:
    subject = await find(db, actor, kind, reference)
    if subject.status in CLOSED[kind]:
        raise AppError(409, "CONVERSATION_CLOSED", "This conversation is closed.")
    if actor.role != "CLIENT" and subject.client_user_id is None:
        raise AppError(409, "NO_CLIENT_ACCOUNT", "This client has no account yet, so they could not read this.")
    await limit("message", str(actor.user_id), 60, timedelta(hours=1))
    message = Message(author_id=actor.user_id, body=body, **{f"{kind}_id": subject.id})
    db.add(message)
    await db.flush()
    if actor.role == "CLIENT":
        readers = await staff_for(db, kind, subject.id)
        # The answer to our question puts the request back in review.
        if kind == "request" and subject.status == "INFO_REQUESTED":
            await requests.move(db, subject.id, "UNDER_REVIEW", actor)
    else:
        readers = [subject.client_user_id]  # type: ignore[list-item]
    await notify(db, readers, "MESSAGE", kind, subject.id, reference=subject.reference, title=subject.title)
    author = await db.get_one(User, actor.user_id)
    await db.commit()
    return _out(message, author, actor)


async def threads(db: AsyncSession, actor: Actor) -> list[Thread]:
    """A client's conversations, the most recent first."""
    kind: Any = case(
        (Message.project_id.is_not(None), "project"),
        (Message.request_id.is_not(None), "request"),
        else_="complaint",
    )
    key = func.coalesce(Message.project_id, Message.request_id, Message.complaint_id)
    latest = (
        select(
            Message.id,
            kind.label("kind"),
            func.coalesce(Project.reference, ServiceRequest.reference, Complaint.reference).label("reference"),
            func.coalesce(Project.title, ServiceRequest.location, Complaint.subject).label("title"),
        )
        .ext(distinct_on(kind, key))
        .outerjoin(Project, Project.id == Message.project_id)
        .outerjoin(ServiceRequest, ServiceRequest.id == Message.request_id)
        .outerjoin(Complaint, Complaint.id == Message.complaint_id)
        .where(
            or_(
                Project.id.is_not(None) & visible_to(actor),
                ServiceRequest.client_id == actor.client_id,
                Complaint.client_id == actor.client_id,
            )
        )
        .order_by(kind, key, Message.id.desc())
        .subquery()
    )
    rows = await db.execute(
        select(latest.c.kind, latest.c.reference, latest.c.title, Message, User)
        .join(Message, Message.id == latest.c.id)
        .join(User, User.id == Message.author_id)
        .order_by(Message.id.desc())
        .limit(200)
    )
    unread = await db.execute(
        select(Notification.entity_type, Notification.params["reference"].astext).where(
            Notification.user_id == actor.user_id, Notification.read_at.is_(None), Notification.kind == "MESSAGE"
        )
    )
    waiting = {(entity, reference) for entity, reference in unread}
    return [
        Thread(
            kind=k,
            reference=reference,
            title=title,
            last_message=message.body[:200],
            last_from_team=author.role.code != "CLIENT",
            last_at=message.created_at,
            unread=(k, reference) in waiting,
        )
        for k, reference, title, message, author in rows
    ]
