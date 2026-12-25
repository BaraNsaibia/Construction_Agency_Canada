"""When appointments are possible: weekly hours, closed periods and kinds of appointment."""

from itertools import pairwise

from sqlalchemy import delete, func, select
from sqlalchemy.dialects.postgresql import Range
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.clock import now
from app.core.errors import AppError, not_found
from app.modules.audit.service import record
from app.modules.auth.actor import Actor
from app.modules.reservations.models import AppointmentType, AvailabilityException, AvailabilityRule, Reservation
from app.modules.reservations.schemas import (
    AppointmentTypeInput,
    AppointmentTypeRow,
    Closure,
    ClosureInput,
    NewAppointmentType,
    NewClosure,
    Opening,
    WorkingHours,
    WorkingHoursInput,
)
from app.modules.reservations.service import LIVE
from app.modules.users.models import Employee, User


async def list_hours(db: AsyncSession) -> list[WorkingHours]:
    """The company first, then everyone who takes appointments."""
    rules: dict[int | None, list[Opening]] = {None: []}
    for rule in await db.scalars(select(AvailabilityRule).order_by(AvailabilityRule.weekday, AvailabilityRule.starts)):
        rules.setdefault(rule.employee_id, []).append(Opening.model_validate(rule, from_attributes=True))
    people = await db.execute(
        select(Employee.id, User.full_name)
        .join(User, User.id == Employee.user_id)
        .where(User.is_active, Employee.takes_appointments)
        .order_by(User.full_name)
    )
    return [WorkingHours(employee_id=None, employee_name=None, hours=rules[None])] + [
        WorkingHours(employee_id=key, employee_name=name, hours=rules.get(key, [])) for key, name in people
    ]


async def set_hours(db: AsyncSession, actor: Actor, data: WorkingHoursInput) -> None:
    hours = sorted(data.hours, key=lambda h: (h.weekday, h.starts))
    if any(h.ends <= h.starts for h in hours) or any(
        a.weekday == b.weekday and b.starts < a.ends for a, b in pairwise(hours)
    ):
        raise AppError(422, "VALIDATION_FAILED", "Each period must end after it starts.", {"hours": "overlap"})
    if data.employee_id and await db.get(Employee, data.employee_id) is None:
        raise not_found()
    same = AvailabilityRule.employee_id.is_not_distinct_from(data.employee_id)
    await db.execute(delete(AvailabilityRule).where(same))
    for h in hours:
        db.add(AvailabilityRule(employee_id=data.employee_id, weekday=h.weekday, starts=h.starts, ends=h.ends))
    record(db, "availability.hours_set", actor.user_id, employee=data.employee_id, periods=len(hours))
    await db.commit()


async def list_closures(db: AsyncSession) -> list[Closure]:
    rows = await db.execute(
        select(AvailabilityException, User.full_name)
        .outerjoin(Employee, Employee.id == AvailabilityException.employee_id)
        .outerjoin(User, User.id == Employee.user_id)
        .where(func.upper(AvailabilityException.during) > now())
        .order_by(func.lower(AvailabilityException.during))
        .limit(300)
    )
    return [
        Closure(
            id=e.id,
            employee_id=e.employee_id,
            employee_name=name,
            start=e.during.lower,
            end=e.during.upper,
            reason=e.reason,
        )
        for e, name in rows
    ]


async def add_closure(db: AsyncSession, actor: Actor, data: ClosureInput) -> NewClosure:
    if data.end <= data.start:
        raise AppError(422, "VALIDATION_FAILED", "It ends before it starts.", {"end": "before_start"})
    if data.employee_id and await db.get(Employee, data.employee_id) is None:
        raise not_found()
    during = Range(data.start, data.end)
    row = AvailabilityException(employee_id=data.employee_id, during=during, reason=data.reason)
    db.add(row)
    await db.flush()
    booked = select(Reservation.reference).where(Reservation.status.in_(LIVE), Reservation.during.overlaps(during))
    if data.employee_id:
        booked = booked.where(Reservation.host_employee_id == data.employee_id)
    clashes = list(await db.scalars(booked.order_by(Reservation.id)))
    record(db, "availability.closed", actor.user_id, employee=data.employee_id, closure=row.id, reason=data.reason)
    await db.commit()
    return NewClosure(id=row.id, clashes=clashes)


async def remove_closure(db: AsyncSession, actor: Actor, key: int) -> None:
    row = await db.get(AvailabilityException, key)
    if row is None:
        raise not_found()
    await db.delete(row)
    record(db, "availability.reopened", actor.user_id, closure=key, reason=row.reason)
    await db.commit()


async def all_types(db: AsyncSession) -> list[AppointmentTypeRow]:
    rows = await db.scalars(select(AppointmentType).order_by(AppointmentType.position, AppointmentType.id))
    return [AppointmentTypeRow.model_validate(t, from_attributes=True) for t in rows]


async def add_type(db: AsyncSession, actor: Actor, data: NewAppointmentType) -> None:
    if await db.scalar(select(AppointmentType.id).where(AppointmentType.code == data.code)):
        raise AppError(409, "CODE_IN_USE", "This code is already used.", {"code": "in_use"})
    last = await db.scalar(select(func.max(AppointmentType.position)))
    row = AppointmentType(position=(last or 0) + 1, **data.model_dump())
    db.add(row)
    await db.flush()
    record(db, "appointment_type.created", actor.user_id, ("appointment_type", row.id), code=data.code)
    await db.commit()


async def edit_type(db: AsyncSession, actor: Actor, code: str, data: AppointmentTypeInput) -> None:
    """Appointments that exist keep the length they were booked with."""
    row = await db.scalar(select(AppointmentType).where(AppointmentType.code == code).with_for_update())
    if row is None:
        raise not_found()
    for name, value in data.model_dump().items():
        setattr(row, name, value)
    record(db, "appointment_type.edited", actor.user_id, ("appointment_type", row.id), code=code, active=data.is_active)
    await db.commit()
