from datetime import datetime, time

from sqlalchemy import ForeignKey, Identity, SmallInteger, func
from sqlalchemy.dialects.postgresql import TSTZRANGE, Range
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.db import Base, Timestamp


class AppointmentType(Base):
    __tablename__ = "appointment_types"
    id: Mapped[int] = mapped_column(Identity(always=True), primary_key=True)
    code: Mapped[str]
    name_en: Mapped[str]
    name_fr: Mapped[str]
    duration_minutes: Mapped[int] = mapped_column(SmallInteger)
    position: Mapped[int] = mapped_column(SmallInteger)
    is_active: Mapped[bool] = mapped_column(default=True)


class AvailabilityRule(Base):
    __tablename__ = "availability_rules"
    id: Mapped[int] = mapped_column(Identity(always=True), primary_key=True)
    employee_id: Mapped[int | None] = mapped_column(ForeignKey("employees.id"))
    weekday: Mapped[int] = mapped_column(SmallInteger)
    starts: Mapped[time]
    ends: Mapped[time]


class AvailabilityException(Base):
    __tablename__ = "availability_exceptions"
    id: Mapped[int] = mapped_column(Identity(always=True), primary_key=True)
    employee_id: Mapped[int | None] = mapped_column(ForeignKey("employees.id"))
    during: Mapped[Range[datetime]] = mapped_column(TSTZRANGE)
    reason: Mapped[str]


class Reservation(Base):
    __tablename__ = "reservations"
    id: Mapped[int] = mapped_column(Identity(always=True), primary_key=True)
    reference: Mapped[str] = mapped_column(server_default=func.next_reference())
    client_id: Mapped[int] = mapped_column(ForeignKey("clients.id"))
    appointment_type_id: Mapped[int] = mapped_column(ForeignKey("appointment_types.id"))
    host_employee_id: Mapped[int] = mapped_column(ForeignKey("employees.id"))
    project_id: Mapped[int | None] = mapped_column(ForeignKey("projects.id"))
    during: Mapped[Range[datetime]] = mapped_column(TSTZRANGE)
    location: Mapped[str | None]
    client_note: Mapped[str | None]
    status: Mapped[str] = mapped_column(default="PENDING")
    cancellation_requested_at: Mapped[datetime | None] = mapped_column(Timestamp)
    cancellation_reason: Mapped[str | None]
    message_to_client: Mapped[str | None]
    rescheduled_from_id: Mapped[int | None] = mapped_column(ForeignKey("reservations.id"))
    is_demonstration: Mapped[bool] = mapped_column(default=False)
    version: Mapped[int] = mapped_column(server_default="1")
    created_at: Mapped[datetime] = mapped_column(Timestamp, server_default=func.now())
    type: Mapped[AppointmentType] = relationship(lazy="joined", innerjoin=True)
