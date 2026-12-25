"""Appointments as the team runs them. Administrators see every calendar, everyone else their own."""

from datetime import UTC, date, datetime, timedelta
from typing import Any

from sqlalchemy import ColumnElement, func, or_, select, true
from sqlalchemy.dialects.postgresql import Range
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.core.clock import company_zone, now
from app.core.db import fetch_page
from app.core.errors import AppError, not_found
from app.core.paging import Page, PageQuery, like, ordered
from app.modules.audit.models import ActivityLog
from app.modules.audit.service import record
from app.modules.auth.actor import Actor
from app.modules.notifications.service import notify
from app.modules.projects.models import Project
from app.modules.reservations.models import Reservation
from app.modules.reservations.schemas import (
    AppointmentTypeOut,
    HostStarts,
    MoveInput,
    ReservationStep,
    StaffAvailability,
    StaffReservation,
    StaffReservationDetail,
    StaffReservationInput,
)
from app.modules.reservations.service import LIVE, about, book, free_starts, type_of
from app.modules.users.models import Client, Employee, User

ClientUser, Host, HostUser = aliased(User), aliased(Employee), aliased(User)


def _within(actor: Actor) -> ColumnElement[bool]:
    return true() if actor.role == "ADMIN" else Reservation.host_employee_id == actor.employee_id


def _query(actor: Actor) -> Any:
    return (
        select(Reservation, ClientUser, Client.phone, HostUser.full_name, Project.reference, Project.title)
        .join(Client, Client.id == Reservation.client_id)
        .join(ClientUser, ClientUser.id == Client.user_id)
        .join(Host, Host.id == Reservation.host_employee_id)
        .join(HostUser, HostUser.id == Host.user_id)
        .outerjoin(Project, Project.id == Reservation.project_id)
        .where(_within(actor))
    )


def _row(r: Reservation, client: User, _: Any, host: str, reference: str | None, title: str | None) -> dict[str, Any]:
    return {
        "reference": r.reference,
        "type": AppointmentTypeOut.model_validate(r.type, from_attributes=True),
        "start": r.during.lower,
        "end": r.during.upper,
        "status": r.status,
        "client_id": r.client_id,
        "client_name": client.full_name,
        "host_id": r.host_employee_id,
        "host_name": host,
        "project_reference": reference,
        "project_title": title,
        "location": r.location,
        "cancellation_requested": r.cancellation_requested_at is not None and r.status in LIVE,
        "is_demonstration": r.is_demonstration,
    }


async def list_all(
    db: AsyncSession, actor: Actor, paging: PageQuery, q: str, status: list[str], host: int | None,
    first: date | None, last: date | None, waiting: bool, sort: str,
) -> Page[StaffReservation]:  # fmt: skip
    query = _query(actor)
    if q:
        term = like(q)
        query = query.where(
            or_(
                Reservation.reference.ilike(term),
                ClientUser.full_name.ilike(term),
                HostUser.full_name.ilike(term),
                Reservation.location.ilike(term),
                Project.title.ilike(term),
            )
        )
    if status:
        query = query.where(Reservation.status.in_(status))
    if host:
        query = query.where(Reservation.host_employee_id == host)
    if first or last:
        zone = await company_zone(db)
        begin = datetime.combine(first, datetime.min.time(), zone) if first else None
        end = datetime.combine(last + timedelta(days=1), datetime.min.time(), zone) if last else None
        query = query.where(Reservation.during.overlaps(Range(begin, end)))
    if waiting:
        # Appointments that need a decision: a new one, or a cancellation the client asked for.
        query = query.where(
            or_(
                Reservation.status == "PENDING",
                (Reservation.status == "CONFIRMED") & Reservation.cancellation_requested_at.is_not(None),
            )
        )
    columns = {
        "start": func.lower(Reservation.during), "client": ClientUser.full_name, "host": HostUser.full_name,
        "status": Reservation.status, "created_at": Reservation.created_at,
    }  # fmt: skip
    rows, total = await fetch_page(db, ordered(query, sort, columns, Reservation.id), paging.page, paging.size)
    return Page(
        items=[StaffReservation(**_row(*r)) for r in rows], page=paging.page, page_size=paging.size, total=total
    )


def actions(r: Reservation) -> list[str]:
    assert r.during.lower
    coming, asked = r.during.lower > now(), r.cancellation_requested_at is not None
    if r.status == "PENDING":
        return ["confirm", "reject", "move"] if coming else ["reject"]
    if r.status == "CONFIRMED":
        return ["cancel", *(["keep"] if asked else []), *(["move"] if coming else [])]
    return []


async def get(db: AsyncSession, actor: Actor, reference: str) -> StaffReservationDetail:
    row = (await db.execute(_query(actor).where(Reservation.reference == reference))).one_or_none()
    if row is None:
        raise not_found()
    r: Reservation = row[0]
    steps = await db.execute(
        select(ActivityLog, User.full_name)
        .outerjoin(User, User.id == ActivityLog.user_id)
        .where(ActivityLog.entity_type == "reservation", ActivityLog.entity_id == r.id)
        .order_by(ActivityLog.id)
    )
    return StaffReservationDetail(
        **_row(*row),
        client_email=row[1].email,
        client_phone=row[2],
        client_note=r.client_note,
        cancellation_reason=r.cancellation_reason,
        message=r.message_to_client,
        moved_from=await db.scalar(select(Reservation.reference).where(Reservation.id == r.rescheduled_from_id)),
        moved_to=await db.scalar(select(Reservation.reference).where(Reservation.rescheduled_from_id == r.id)),
        history=[
            ReservationStep(action=s.action, by=by, after=s.changes.get("after"), created_at=s.created_at)
            for s, by in steps
        ],
        created_at=r.created_at,
        actions=actions(r),
    )


async def _locked(db: AsyncSession, actor: Actor, reference: str, step: str) -> Reservation:
    row = await db.scalar(
        select(Reservation).where(Reservation.reference == reference, _within(actor)).with_for_update(of=Reservation)
    )
    if row is None:
        raise not_found()
    if step not in actions(row):
        if step == "confirm" and row.status == "PENDING":
            raise AppError(409, "APPOINTMENT_FIXED", "This time has already passed.")
        raise AppError(409, "STATUS_REFUSED", "The appointment cannot take this step from its current status.")
    return row


async def _tell_client(db: AsyncSession, row: Reservation, kind: Any) -> None:
    client = await db.scalar(select(Client.user_id).where(Client.id == row.client_id))
    assert client is not None
    await notify(db, [client], kind, "reservation", row.id, **about(row))


async def decide(db: AsyncSession, actor: Actor, reference: str, step: str, message: str | None) -> None:
    """Confirm, reject or cancel, or keep an appointment the client wanted to cancel."""
    row = await _locked(db, actor, reference, step)
    status = {"confirm": "CONFIRMED", "reject": "REJECTED", "cancel": "CANCELLED", "keep": "CONFIRMED"}[step]
    if step == "keep":
        if not message:
            raise AppError(422, "VALIDATION_FAILED", "Tell the client why.", {"message": "missing"})
        row.cancellation_requested_at = None
    record(db, "reservation.status", actor.user_id, ("reservation", row.id), before=row.status, after=status)
    row.status, row.message_to_client = status, message
    await _tell_client(db, row, f"RESERVATION_{status}")
    await db.commit()


async def _tell_host(db: AsyncSession, actor: Actor, row: Reservation) -> None:
    host = await db.scalar(select(Employee.user_id).where(Employee.id == row.host_employee_id))
    if host and host != actor.user_id:
        await notify(db, [host], "RESERVATION_ASSIGNED", "reservation", row.id, **about(row))


async def move(db: AsyncSession, actor: Actor, reference: str, data: MoveInput) -> str:
    """The team chooses another time. The old one is given up only if the new one is really free."""
    old = await _locked(db, actor, reference, "move")
    host = data.host_id or old.host_employee_id
    if actor.role != "ADMIN" and host != actor.employee_id:
        raise AppError(403, "NOT_ALLOWED", "Your account does not have access to this.")
    changed_host, before = host != old.host_employee_id, old.status
    old.status = "CANCELLED"
    await db.flush()
    new = await book(
        db, old.client_id, old.type, data.start, old, host,
        project_id=old.project_id, location=old.location, client_note=old.client_note, status="CONFIRMED",
        message_to_client=data.message,
    )  # fmt: skip
    await db.refresh(new, ["type"])
    record(db, "reservation.status", actor.user_id, ("reservation", old.id), before=before, after="CANCELLED")
    record(db, "reservation.rescheduled", actor.user_id, ("reservation", new.id), previous=old.reference)
    await _tell_client(db, new, "RESERVATION_MOVED")
    if changed_host:
        await _tell_host(db, actor, new)
    await db.commit()
    return new.reference


async def create(db: AsyncSession, actor: Actor, data: StaffReservationInput, status: str = "CONFIRMED") -> str:
    """Made for a client. A PENDING one holds the time until somebody on the team confirms it."""
    kind, project = await type_of(db, data.type), None
    active = await db.scalar(
        select(User.is_active).join(Client, Client.user_id == User.id).where(Client.id == data.client_id)
    )
    if not active:
        raise AppError(422, "VALIDATION_FAILED", "This client cannot be booked.", {"client_id": "unknown"})
    if data.project:
        project = await db.scalar(
            select(Project).where(Project.reference == data.project, Project.client_id == data.client_id)
        )
        if project is None:
            raise AppError(422, "VALIDATION_FAILED", "This is not one of their projects.", {"project": "unknown"})
    row = await book(
        db, data.client_id, kind, data.start, None, data.host_id,
        project_id=project and project.id, location=data.location or (project and project.location),
        status=status, message_to_client=data.message,
    )  # fmt: skip
    await db.refresh(row, ["type"])
    record(db, "reservation.created", actor.user_id, ("reservation", row.id), by_team=True)
    if status == "CONFIRMED":
        await _tell_client(db, row, "RESERVATION_CONFIRMED")
    await _tell_host(db, actor, row)
    await db.commit()
    return row.reference


async def availability(
    db: AsyncSession, actor: Actor, code: str, first: date, last: date, client_id: int | None, moving: str | None
) -> StaffAvailability:
    """Free times per person, with the same rules clients book under."""
    if not timedelta(0) <= last - first <= timedelta(days=42):
        raise AppError(422, "VALIDATION_FAILED", "Ask for at most six weeks at a time.", {"to": "out_of_range"})
    key = None
    if moving:
        row = await db.scalar(select(Reservation).where(Reservation.reference == moving, _within(actor)))
        if row is None:
            raise not_found()
        key, client_id = row.id, row.client_id
    kind = await type_of(db, code)
    free = await free_starts(db, client_id or 0, kind, first, last, key)
    if actor.role != "ADMIN":
        free = {host: starts for host, starts in free.items() if host == actor.employee_id}
    names = await db.execute(
        select(Employee.id, User.full_name).join(User, User.id == Employee.user_id).where(Employee.id.in_(free))
    )
    return StaffAvailability(
        time_zone=(await company_zone(db)).key,
        duration_minutes=kind.duration_minutes,
        hosts=[
            HostStarts(host_id=key, host_name=name, starts=[s.astimezone(UTC) for s in free[key]])
            for key, name in sorted(names, key=lambda n: n[1])
        ],
    )
