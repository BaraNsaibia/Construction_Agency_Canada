"""The client directory. A project manager sees the clients of their own projects and requests."""

from typing import Any, Literal

from sqlalchemy import ColumnElement, case, func, inspect, or_, select, true
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.db import fetch_page
from app.core.errors import not_found
from app.core.paging import Page, PageQuery, like, ordered
from app.modules.audit.service import record
from app.modules.auth.actor import Actor
from app.modules.clients.schemas import (
    ClientDetail,
    ClientEdit,
    ClientRow,
    Contact,
    OfComplaint,
    OfProject,
    OfRequest,
    OfReservation,
)
from app.modules.complaints.models import Complaint
from app.modules.conversations.models import Message
from app.modules.conversations.subjects import complaints_open_to, requests_open_to
from app.modules.projects.models import Project
from app.modules.projects.policy import managed_by
from app.modules.requests.models import ServiceRequest
from app.modules.requests.service import OPEN
from app.modules.reservations.models import AppointmentType, Reservation
from app.modules.users.models import Client, User

ENDED = ("COMPLETED", "CANCELLED")


def _count(model: Any, *where: ColumnElement[bool]) -> Any:
    return select(func.count()).where(model.client_id == Client.id, *where).correlate(Client).scalar_subquery()


ACTIVE_PROJECTS = _count(Project, Project.status.not_in(ENDED), Project.archived_at.is_(None))
OPEN_REQUESTS = _count(ServiceRequest, ServiceRequest.status.in_(OPEN))


def _within(actor: Actor) -> ColumnElement[bool]:
    if actor.role == "ADMIN":
        return true()
    projects = select(Project.client_id).where(managed_by(actor), Project.client_id.is_not(None))
    requests = select(ServiceRequest.client_id).where(requests_open_to(actor), ServiceRequest.client_id.is_not(None))
    return or_(Client.id.in_(projects), Client.id.in_(requests))


def _query(actor: Actor) -> Any:
    return (
        select(Client, User, ACTIVE_PROJECTS, OPEN_REQUESTS).join(User, User.id == Client.user_id).where(_within(actor))
    )


def _row(client: Client, user: User, projects: int, requests: int) -> dict[str, Any]:
    return {
        "id": client.id,
        "user_id": user.id,
        "name": user.full_name,
        "company_name": client.company_name,
        "email": user.email,
        "phone": client.phone,
        "is_active": user.is_active,
        "is_open": user.password_hash is not None and user.email_verified_at is not None,
        "is_demonstration": user.is_demonstration,
        "active_projects": projects,
        "open_requests": requests,
        "created_at": client.created_at,
    }


async def list_all(
    db: AsyncSession, actor: Actor, paging: PageQuery, q: str, is_active: bool | None,
    work: Literal["projects", "requests"] | None, sort: str,
) -> Page[ClientRow]:  # fmt: skip
    query = _query(actor)
    if q:
        term = like(q)
        query = query.where(
            or_(
                User.full_name.ilike(term),
                User.email.ilike(term),
                Client.company_name.ilike(term),
                Client.phone.ilike(term),
            )
        )
    if is_active is not None:
        query = query.where(User.is_active == is_active)
    if work:
        query = query.where((ACTIVE_PROJECTS if work == "projects" else OPEN_REQUESTS) > 0)
    columns = {
        "name": User.full_name, "created_at": Client.created_at, "company_name": Client.company_name,
        "active_projects": ACTIVE_PROJECTS, "open_requests": OPEN_REQUESTS,
    }  # fmt: skip
    rows, total = await fetch_page(db, ordered(query, sort, columns, Client.id), paging.page, paging.size)
    return Page(items=[ClientRow(**_row(*r)) for r in rows], page=paging.page, page_size=paging.size, total=total)


async def get(db: AsyncSession, actor: Actor, key: int) -> ClientDetail:
    row = (await db.execute(_query(actor).where(Client.id == key))).one_or_none()
    if row is None:
        raise not_found()
    client, user = row[0], row[1]
    # The same limits apply inside the profile: a manager sees their own part of this client's records.
    requests = await db.scalars(
        select(ServiceRequest)
        .where(ServiceRequest.client_id == key, requests_open_to(actor))
        .order_by(ServiceRequest.id.desc())
    )
    projects = await db.scalars(
        select(Project).where(Project.client_id == key, managed_by(actor)).order_by(Project.id.desc())
    )
    reservations = await db.execute(
        select(Reservation, AppointmentType)
        .join(AppointmentType, AppointmentType.id == Reservation.appointment_type_id)
        .where(
            Reservation.client_id == key,
            or_(actor.role == "ADMIN", Reservation.host_employee_id == actor.employee_id),
        )
        .order_by(func.lower(Reservation.during).desc())
        .limit(100)
    )
    complaints = await db.scalars(
        select(Complaint).where(Complaint.client_id == key, complaints_open_to(actor)).order_by(Complaint.id.desc())
    )
    return ClientDetail(
        **_row(*row),
        address=client.address,
        language=user.language,
        requests=[OfRequest.model_validate(r, from_attributes=True) for r in requests],
        projects=[
            OfProject(
                reference=p.reference,
                title=p.title,
                status=p.status,
                progress_pct=float(p.progress_pct),
                is_archived=p.archived_at is not None,
            )
            for p in projects
        ],
        reservations=[
            OfReservation(
                reference=r.reference, type_en=t.name_en, type_fr=t.name_fr, start=r.during.lower, status=r.status
            )
            for r, t in reservations
        ],
        complaints=[OfComplaint.model_validate(c, from_attributes=True) for c in complaints],
        messages=await _messages(db, actor, key),
        can_edit=actor.role == "ADMIN",
    )


async def _messages(db: AsyncSession, actor: Actor, key: int) -> list[Contact]:
    kind = case(
        (Message.project_id.is_not(None), "project"), (Message.request_id.is_not(None), "request"), else_="complaint"
    )
    rows = await db.execute(
        select(
            Message,
            User,
            kind,
            func.coalesce(Project.reference, ServiceRequest.reference, Complaint.reference),
        )
        .join(User, User.id == Message.author_id)
        .outerjoin(Project, (Project.id == Message.project_id) & managed_by(actor))
        .outerjoin(ServiceRequest, (ServiceRequest.id == Message.request_id) & requests_open_to(actor))
        .outerjoin(Complaint, (Complaint.id == Message.complaint_id) & complaints_open_to(actor))
        .where(func.coalesce(Project.client_id, ServiceRequest.client_id, Complaint.client_id) == key)
        .order_by(Message.id.desc())
        .limit(100)
    )
    return [
        Contact(
            kind=k,
            reference=reference,
            author=author.full_name,
            from_team=author.role.code != "CLIENT",
            body=message.body,
            created_at=message.created_at,
        )
        for message, author, k, reference in rows
    ]


async def edit(db: AsyncSession, actor: Actor, key: int, data: ClientEdit) -> None:
    row = (
        await db.execute(
            select(Client, User)
            .join(User, User.id == Client.user_id)
            .where(Client.id == key)
            .with_for_update(of=Client)
        )
    ).one_or_none()
    if row is None:
        raise not_found()
    client, user = row
    user.full_name, user.language = data.name, data.language
    client.company_name, client.phone, client.address = data.company_name, data.phone, data.address
    changed = sorted({*_dirty(client), *_dirty(user)})
    if changed:
        record(db, "client.edited", actor.user_id, ("client", key), fields=changed)
        await db.commit()


def _dirty(row: Any) -> list[str]:
    return [a.key for a in inspect(row).attrs if a.history.has_changes()]
