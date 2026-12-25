from datetime import UTC, date, datetime, timedelta

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import Range
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.core.clock import company_zone, now
from app.core.errors import AppError, not_found
from app.core.rate_limit import limit
from app.modules.audit.service import record
from app.modules.auth.actor import Actor
from app.modules.notifications.service import administrators, notify
from app.modules.projects.models import Project, ProjectMember
from app.modules.projects.policy import visible_to
from app.modules.reservations.calendar import HORIZON, NOTICE, Hours, Period, open_starts
from app.modules.reservations.models import AppointmentType, AvailabilityException, AvailabilityRule, Reservation
from app.modules.reservations.schemas import (
    AppointmentTypeOut,
    Availability,
    ClientReservation,
    ReservationInput,
)
from app.modules.users.models import Employee, User

LIVE = ("PENDING", "CONFIRMED")


async def list_types(db: AsyncSession) -> list[AppointmentTypeOut]:
    rows = await db.scalars(select(AppointmentType).where(AppointmentType.is_active).order_by(AppointmentType.position))
    return [AppointmentTypeOut.model_validate(t, from_attributes=True) for t in rows]


async def type_of(db: AsyncSession, code: str) -> AppointmentType:
    row = await db.scalar(select(AppointmentType).where(AppointmentType.code == code, AppointmentType.is_active))
    if row is None:
        raise not_found()
    return row


async def free_starts(
    db: AsyncSession, client_id: int, kind: AppointmentType, first: date, last: date, moving: int | None = None
) -> dict[int, list[datetime]]:
    """Free starts of each employee who takes appointments. Leaves out times when the client is busy."""
    zone = await company_zone(db)
    hosts = list(
        await db.scalars(
            select(Employee.id)
            .join(User, User.id == Employee.user_id)
            .where(Employee.takes_appointments, User.is_active)
        )
    )
    if not hosts:
        return {}
    window = Range(
        datetime.combine(first, datetime.min.time(), zone),
        datetime.combine(last + timedelta(days=1), datetime.min.time(), zone),
    )
    hours: dict[int | None, list[Hours]] = {}
    for rule in await db.scalars(select(AvailabilityRule)):
        hours.setdefault(rule.employee_id, []).append(Hours(rule.weekday, rule.starts, rule.ends))
    everyone: list[Period] = []
    busy: dict[int, list[Period]] = {host: [] for host in hosts}

    def note(host: int | None, during: Range[datetime]) -> None:
        assert during.lower and during.upper
        if host is None:
            everyone.append((during.lower, during.upper))
        elif host in busy:
            busy[host].append((during.lower, during.upper))

    closed = select(AvailabilityException).where(AvailabilityException.during.overlaps(window))
    for exception in await db.scalars(closed):
        note(exception.employee_id, exception.during)
    booked = select(Reservation).where(Reservation.status.in_(LIVE), Reservation.during.overlaps(window))
    if moving:
        booked = booked.where(Reservation.id != moving)
    for r in await db.scalars(booked):
        note(None if r.client_id == client_id else r.host_employee_id, r.during)

    earliest, latest = now() + NOTICE, now() + HORIZON
    length = timedelta(minutes=kind.duration_minutes)
    free: dict[int, list[datetime]] = {}
    for host in hosts:
        # An employee's own hours replace the company's.
        weekly = hours.get(host) or hours.get(None, [])
        starts = open_starts(first, last, weekly, everyone + busy[host], length, zone)
        free[host] = [start for start in starts if earliest <= start <= latest]
    return free


async def availability(
    db: AsyncSession, actor: Actor, code: str, first: date, last: date, moving: str | None
) -> Availability:
    if not timedelta(0) <= last - first <= timedelta(days=42):
        raise AppError(422, "VALIDATION_FAILED", "Ask for at most six weeks at a time.", {"to": "out_of_range"})
    kind, key = await type_of(db, code), None
    if moving:
        key = (await _own(db, actor, moving)).id
    free = await free_starts(db, actor.client_id or 0, kind, first, last, key)
    return Availability(
        time_zone=(await company_zone(db)).key,
        duration_minutes=kind.duration_minutes,
        starts=sorted({start for starts in free.values() for start in starts}),
    )


async def book(
    db: AsyncSession,
    client_id: int,
    kind: AppointmentType,
    start: datetime,
    moving: Reservation | None,
    host_id: int | None = None,
    **details: object,
) -> Reservation:
    """Bookings are made one at a time, so each sees the one before. The database's own rule stands behind this."""
    await db.execute(select(func.pg_advisory_xact_lock(func.hashtext("reservations"))))
    start = start.astimezone(UTC)
    day = start.astimezone(await company_zone(db)).date()
    free = await free_starts(db, client_id, kind, day, day, moving.id if moving else None)
    hosts = [host for host, starts in free.items() if start in starts and host_id in (None, host)]
    if not hosts:
        raise AppError(409, "SLOT_TAKEN", "This time is no longer free. Please choose another one.")
    # First the manager of the project, then whoever has the fewest appointments coming.
    managers = set(
        await db.scalars(
            select(ProjectMember.employee_id).where(
                ProjectMember.project_id == details.get("project_id"), ProjectMember.role == "MANAGER"
            )
        )
    )
    load = select(Reservation.host_employee_id, func.count()).where(
        Reservation.status.in_(LIVE), func.lower(Reservation.during) > now()
    )
    coming = {host: count for host, count in await db.execute(load.group_by(Reservation.host_employee_id))}
    host = min(hosts, key=lambda h: (h not in managers, coming.get(h, 0), h))
    row = Reservation(
        client_id=client_id,
        appointment_type_id=kind.id,
        host_employee_id=host,
        during=Range(start, start + timedelta(minutes=kind.duration_minutes)),
        rescheduled_from_id=moving.id if moving else None,
        **details,
    )
    db.add(row)
    try:
        await db.flush()
    except IntegrityError as e:
        await db.rollback()
        raise AppError(409, "SLOT_TAKEN", "This time is no longer free. Please choose another one.") from e
    await db.refresh(row, ["reference"])
    return row


async def _tell_staff(db: AsyncSession, row: Reservation, kind: str) -> None:
    host = await db.scalar(select(Employee.user_id).where(Employee.id == row.host_employee_id))
    readers = {*await administrators(db), *([host] if host else [])}
    await notify(db, readers, kind, "reservation", row.id, **about(row))  # type: ignore[arg-type]


def about(row: Reservation) -> dict[str, str]:
    assert row.during.lower
    return {"reference": row.reference, "type": row.type.code, "start": row.during.lower.astimezone(UTC).isoformat()}


async def create(db: AsyncSession, actor: Actor, data: ReservationInput) -> str:
    await limit("reservation", str(actor.user_id), 20, timedelta(hours=1))
    kind, project = await type_of(db, data.type), None
    if data.project:
        project = await db.scalar(select(Project).where(Project.reference == data.project, visible_to(actor)))
        if project is None:
            raise not_found()
    location = data.location or (project and project.location)
    row = await book(
        db,
        actor.client_id or 0,
        kind,
        data.start,
        None,
        project_id=project and project.id,
        location=location,
        client_note=data.note,
    )
    await db.refresh(row, ["type"])
    record(db, "reservation.created", actor.user_id, ("reservation", row.id))
    await _tell_staff(db, row, "NEW_RESERVATION")
    await notify(db, [actor.user_id], "RESERVATION_RECEIVED", "reservation", row.id, **about(row))
    await db.commit()
    return row.reference


async def _own(db: AsyncSession, actor: Actor, reference: str, lock: bool = False) -> Reservation:
    query = select(Reservation).where(Reservation.reference == reference, Reservation.client_id == actor.client_id)
    row = await db.scalar(query.with_for_update(of=Reservation) if lock else query)
    if row is None:
        raise not_found()
    return row


def _changeable(row: Reservation) -> bool:
    assert row.during.lower
    return row.status in LIVE and not row.cancellation_requested_at and row.during.lower > now()


def _require_changeable(row: Reservation) -> None:
    if not _changeable(row):
        raise AppError(409, "APPOINTMENT_FIXED", "This appointment can no longer be changed here.")


async def cancel(db: AsyncSession, actor: Actor, reference: str, reason: str | None) -> None:
    """A request nobody confirmed is simply taken back. A confirmed appointment is cancelled by the team."""
    row = await _own(db, actor, reference, lock=True)
    _require_changeable(row)
    row.cancellation_reason = reason
    if row.status == "PENDING":
        row.status = "CANCELLED"
        record(db, "reservation.cancelled", actor.user_id, ("reservation", row.id))
        await _tell_staff(db, row, "CLIENT_CANCELLED")
    else:
        row.cancellation_requested_at = now()
        record(db, "reservation.cancellation_requested", actor.user_id, ("reservation", row.id))
        await _tell_staff(db, row, "CANCELLATION_REQUESTED")
    await db.commit()


async def reschedule(db: AsyncSession, actor: Actor, reference: str, start: datetime) -> str:
    """The old time is given up only if the new one is obtained, in one transaction."""
    await limit("reservation", str(actor.user_id), 20, timedelta(hours=1))
    old = await _own(db, actor, reference, lock=True)
    _require_changeable(old)
    old.status = "CANCELLED"
    await db.flush()
    new = await book(
        db, old.client_id, old.type, start, old,
        project_id=old.project_id, location=old.location, client_note=old.client_note,
    )  # fmt: skip
    await db.refresh(new, ["type"])
    record(db, "reservation.rescheduled", actor.user_id, ("reservation", new.id), previous=old.reference)
    await _tell_staff(db, new, "NEW_RESERVATION")
    await notify(db, [actor.user_id], "RESERVATION_RECEIVED", "reservation", new.id, **about(new))
    await db.commit()
    return new.reference


async def list_for_client(db: AsyncSession, actor: Actor) -> list[ClientReservation]:
    before, after = aliased(Reservation), aliased(Reservation)
    rows = await db.execute(
        select(Reservation, Project.reference, Project.title, User.full_name, before.reference, after.reference)
        .join(Employee, Employee.id == Reservation.host_employee_id)
        .join(User, User.id == Employee.user_id)
        .outerjoin(Project, Project.id == Reservation.project_id)
        .outerjoin(before, before.id == Reservation.rescheduled_from_id)
        .outerjoin(after, after.rescheduled_from_id == Reservation.id)
        .where(Reservation.client_id == actor.client_id)
        .order_by(func.lower(Reservation.during).desc(), Reservation.id.desc())
        .limit(300)
    )
    return [
        ClientReservation(
            reference=r.reference,
            type=AppointmentTypeOut.model_validate(r.type, from_attributes=True),
            start=r.during.lower,
            end=r.during.upper,
            status=r.status,
            host=host if r.status in ("CONFIRMED", "COMPLETED") else None,
            project_reference=reference,
            project_title=title,
            location=r.location,
            note=r.client_note,
            cancellation_requested=r.cancellation_requested_at is not None,
            message=r.message_to_client,
            moved_from=moved_from,
            moved_to=moved_to,
            can_change=_changeable(r),
        )
        for r, reference, title, host, moved_from, moved_to in rows
    ]
