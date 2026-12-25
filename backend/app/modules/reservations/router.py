from datetime import date
from typing import Annotated, Literal

from fastapi import APIRouter, Query

from app.core.db import Db
from app.core.inputs import Reference
from app.core.paging import Page, Paging, Search, Sort
from app.modules.auth.actor import AdminOnly, ClientOnly, StaffOnly
from app.modules.requests.schemas import Receipt
from app.modules.reservations import hours, service
from app.modules.reservations import staff as team
from app.modules.reservations.schemas import (
    AppointmentTypeInput,
    AppointmentTypeOut,
    AppointmentTypeRow,
    Availability,
    ClientReservation,
    Closure,
    ClosureInput,
    DecisionInput,
    MoveInput,
    NewAppointmentType,
    NewClosure,
    ReasonInput,
    RescheduleInput,
    ReservationInput,
    ReservationStatus,
    StaffAvailability,
    StaffReservation,
    StaffReservationDetail,
    StaffReservationInput,
    WorkingHours,
    WorkingHoursInput,
)

portal = APIRouter(prefix="/portal", tags=["Client portal"])
staff = APIRouter(prefix="/reservations", tags=["Reservations, staff"])
calendar = APIRouter(tags=["Availability, staff"])

Step = Literal["confirm", "reject", "cancel", "keep"]


@portal.get("/appointment-types")
async def appointment_types(db: Db, actor: ClientOnly) -> list[AppointmentTypeOut]:
    """What can be booked, and how long it takes."""
    return await service.list_types(db)


@portal.get("/availability")
async def availability(
    type: Annotated[str, Query(max_length=40)],
    first: Annotated[date, Query(alias="from")],
    last: Annotated[date, Query(alias="to")],
    db: Db,
    actor: ClientOnly,
    moving: Annotated[Reference | None, Query(description="An appointment to move. Its time counts as free")] = None,
) -> Availability:
    """Free times between two dates, from real opening hours, absences and bookings."""
    return await service.availability(db, actor, type, first, last, moving)


@portal.get("/reservations")
async def my_reservations(db: Db, actor: ClientOnly) -> list[ClientReservation]:
    """One's own appointments."""
    return await service.list_for_client(db, actor)


@portal.post("/reservations", status_code=201)
async def reserve(data: ReservationInput, db: Db, actor: ClientOnly) -> Receipt:
    """Books a free time. Of two people who choose the same one, only the first gets it."""
    return Receipt(reference=await service.create(db, actor, data))


@portal.post("/reservations/{reference}/cancel", status_code=204)
async def cancel(reference: Reference, data: ReasonInput, db: Db, actor: ClientOnly) -> None:
    """Cancels a pending appointment, or asks to cancel a confirmed one."""
    await service.cancel(db, actor, reference, data.reason)


@portal.post("/reservations/{reference}/reschedule", status_code=201)
async def reschedule(reference: Reference, data: RescheduleInput, db: Db, actor: ClientOnly) -> Receipt:
    """Moves an appointment to another free time."""
    return Receipt(reference=await service.reschedule(db, actor, reference, data.start))


@staff.get("")
async def reservations(
    db: Db, actor: StaffOnly, paging: Paging, q: Search = "",
    status: Annotated[list[ReservationStatus] | None, Query()] = None, host: int | None = None,
    first: Annotated[date | None, Query(alias="from")] = None, last: Annotated[date | None, Query(alias="to")] = None,
    waiting: bool = False, sort: Sort = "-start",
) -> Page[StaffReservation]:  # fmt: skip
    """Appointments. Administrators see all, others their own calendar."""
    return await team.list_all(db, actor, paging, q, list(status or []), host, first, last, waiting, sort)


@staff.post("", status_code=201)
async def book(data: StaffReservationInput, db: Db, actor: AdminOnly) -> Receipt:
    """Books an appointment for a client."""
    return Receipt(reference=await team.create(db, actor, data))


@staff.get("/{reference}")
async def reservation(reference: Reference, db: Db, actor: StaffOnly) -> StaffReservationDetail:
    """One appointment."""
    return await team.get(db, actor, reference)


@staff.post("/{reference}/move", status_code=201)
async def move(reference: Reference, data: MoveInput, db: Db, actor: StaffOnly) -> Receipt:
    """Moves an appointment to another free time and tells the client."""
    return Receipt(reference=await team.move(db, actor, reference, data))


@staff.post("/{reference}/{step}", status_code=204)
async def decide(reference: Reference, step: Step, data: DecisionInput, db: Db, actor: StaffOnly) -> None:
    """Confirms, rejects or cancels an appointment, or keeps one that the client wanted to cancel."""
    await team.decide(db, actor, reference, step, data.message)


@calendar.get("/availability")
async def free_times(
    type: Annotated[str, Query(max_length=40)], first: Annotated[date, Query(alias="from")],
    last: Annotated[date, Query(alias="to")], db: Db, actor: StaffOnly, client_id: int | None = None,
    moving: Reference | None = None,
) -> StaffAvailability:  # fmt: skip
    """Free times between two dates."""
    return await team.availability(db, actor, type, first, last, client_id, moving)


@calendar.get("/appointment-types")
async def all_types(db: Db, _: StaffOnly) -> list[AppointmentTypeRow]:
    """Every appointment subject, also the ones not offered now."""
    return await hours.all_types(db)


@calendar.post("/appointment-types", status_code=204)
async def add_type(data: NewAppointmentType, db: Db, actor: AdminOnly) -> None:
    """Adds an appointment subject."""
    await hours.add_type(db, actor, data)


@calendar.patch("/appointment-types/{code}", status_code=204)
async def edit_type(code: str, data: AppointmentTypeInput, db: Db, actor: AdminOnly) -> None:
    """Changes an appointment subject or stops offering it."""
    await hours.edit_type(db, actor, code, data)


@calendar.get("/working-hours")
async def working_hours(db: Db, _: AdminOnly) -> list[WorkingHours]:
    """Opening hours of the company and of people with hours of their own."""
    return await hours.list_hours(db)


@calendar.put("/working-hours", status_code=204)
async def set_working_hours(data: WorkingHoursInput, db: Db, actor: AdminOnly) -> None:
    """Replaces the hours of the company or of one person."""
    await hours.set_hours(db, actor, data)


@calendar.get("/closures")
async def closures(db: Db, _: AdminOnly) -> list[Closure]:
    """Closed days and absences to come."""
    return await hours.list_closures(db)


@calendar.post("/closures", status_code=201)
async def close(data: ClosureInput, db: Db, actor: AdminOnly) -> NewClosure:
    """Adds a closed period, and names the appointments that fall into it."""
    return await hours.add_closure(db, actor, data)


@calendar.delete("/closures/{closure_id}", status_code=204)
async def reopen(closure_id: int, db: Db, actor: AdminOnly) -> None:
    """Removes a closed period."""
    await hours.remove_closure(db, actor, closure_id)
