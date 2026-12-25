from datetime import datetime, time
from typing import Annotated, Literal

from pydantic import AwareDatetime, BaseModel, Field, StringConstraints

from app.core.inputs import Input, Name, Note, Place, Reference

ReservationStatus = Literal["PENDING", "CONFIRMED", "REJECTED", "CANCELLED", "COMPLETED"]


class AppointmentTypeOut(BaseModel):
    code: str
    name_en: str
    name_fr: str
    duration_minutes: int


class Availability(BaseModel):
    time_zone: str
    duration_minutes: int
    starts: list[datetime]


class ReservationInput(Input):
    type: Annotated[str, StringConstraints(pattern=r"^[a-z-]{1,40}$")]
    start: AwareDatetime
    project: Reference | None = None
    location: Place | None = None
    note: Note | None = None


class RescheduleInput(Input):
    start: AwareDatetime


class ReasonInput(Input):
    reason: Note | None = None


class DecisionInput(Input):
    message: Note | None = None


class ClientReservation(BaseModel):
    reference: str
    type: AppointmentTypeOut
    start: datetime
    end: datetime
    status: ReservationStatus
    # Named once the appointment is confirmed.
    host: str | None
    project_reference: str | None
    project_title: str | None
    location: str | None
    note: str | None
    cancellation_requested: bool
    message: str | None
    moved_from: str | None
    moved_to: str | None
    can_change: bool


class StaffReservation(BaseModel):
    reference: str
    type: AppointmentTypeOut
    start: datetime
    end: datetime
    status: ReservationStatus
    client_id: int
    client_name: str
    host_id: int
    host_name: str
    project_reference: str | None
    project_title: str | None
    location: str | None
    cancellation_requested: bool
    is_demonstration: bool


ReservationAction = Literal["confirm", "reject", "cancel", "keep", "move"]


class ReservationStep(BaseModel):
    action: str
    by: str | None
    after: str | None
    created_at: datetime


class StaffReservationDetail(StaffReservation):
    client_email: str
    client_phone: str | None
    client_note: str | None
    cancellation_reason: str | None
    message: str | None
    moved_from: str | None
    moved_to: str | None
    history: list[ReservationStep]
    created_at: datetime
    actions: list[ReservationAction]


class StaffReservationInput(Input):
    """Made by the team for a client, so it is confirmed at once."""

    client_id: int
    type: Annotated[str, StringConstraints(pattern=r"^[a-z-]{1,40}$")]
    start: AwareDatetime
    host_id: int | None = None
    project: Reference | None = None
    location: Place | None = None
    message: Note | None = None


class MoveInput(Input):
    start: AwareDatetime
    host_id: int | None = None
    message: Note | None = None


class HostStarts(BaseModel):
    host_id: int
    host_name: str
    starts: list[datetime]


class StaffAvailability(BaseModel):
    time_zone: str
    duration_minutes: int
    hosts: list[HostStarts]


class Opening(BaseModel):
    weekday: Annotated[int, Field(ge=1, le=7)]
    starts: time
    ends: time


class WorkingHours(BaseModel):
    """Null means the hours of the whole company."""

    employee_id: int | None
    employee_name: str | None
    hours: list[Opening]


class WorkingHoursInput(Input):
    employee_id: int | None = None
    # An employee without hours of their own follows the company's.
    hours: Annotated[list[Opening], Field(max_length=28)]


class ClosureInput(Input):
    employee_id: int | None = None
    start: AwareDatetime
    end: AwareDatetime
    reason: Place


class Closure(BaseModel):
    id: int
    employee_id: int | None
    employee_name: str | None
    start: datetime
    end: datetime
    reason: str


class NewClosure(BaseModel):
    id: int
    # Appointments already made for that time. They stay until somebody moves them.
    clashes: list[str]


class AppointmentTypeInput(Input):
    name_en: Name
    name_fr: Name
    duration_minutes: Annotated[int, Field(ge=15, le=480, multiple_of=15)]
    is_active: bool = True


class NewAppointmentType(AppointmentTypeInput):
    code: Annotated[str, StringConstraints(pattern=r"^[a-z][a-z-]{0,39}$")]


class AppointmentTypeRow(AppointmentTypeOut):
    is_active: bool
