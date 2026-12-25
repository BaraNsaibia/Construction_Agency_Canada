from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import ForeignKey, Identity, Numeric, func
from sqlalchemy.dialects.postgresql import CITEXT
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.db import Base, Timestamp


class Service(Base):
    __tablename__ = "services"
    id: Mapped[int] = mapped_column(Identity(always=True), primary_key=True)
    code: Mapped[str]
    name_en: Mapped[str]
    name_fr: Mapped[str]
    summary_en: Mapped[str]
    summary_fr: Mapped[str]
    position: Mapped[int]
    is_active: Mapped[bool] = mapped_column(default=True)


class ServiceRequest(Base):
    __tablename__ = "service_requests"
    id: Mapped[int] = mapped_column(Identity(always=True), primary_key=True)
    reference: Mapped[str] = mapped_column(server_default=func.next_reference())
    client_id: Mapped[int | None] = mapped_column(ForeignKey("clients.id"))
    service_id: Mapped[int] = mapped_column(ForeignKey("services.id"))
    manager_id: Mapped[int | None] = mapped_column(ForeignKey("employees.id"))
    contact_name: Mapped[str]
    contact_email: Mapped[str] = mapped_column(CITEXT)
    contact_phone: Mapped[str | None]
    construction_type: Mapped[str | None]
    location: Mapped[str]
    description: Mapped[str]
    additional_requirements: Mapped[str | None]
    estimated_budget: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    desired_start: Mapped[date | None]
    preferred_appointment: Mapped[datetime | None] = mapped_column(Timestamp)
    status: Mapped[str] = mapped_column(default="NEW")
    is_demonstration: Mapped[bool] = mapped_column(default=False)
    version: Mapped[int] = mapped_column(server_default="1")
    created_at: Mapped[datetime] = mapped_column(Timestamp, server_default=func.now())
    service: Mapped[Service] = relationship(lazy="joined", innerjoin=True)


class RequestStatusChange(Base):
    __tablename__ = "request_status_history"
    id: Mapped[int] = mapped_column(Identity(always=True), primary_key=True)
    request_id: Mapped[int] = mapped_column(ForeignKey("service_requests.id"))
    from_status: Mapped[str | None]
    to_status: Mapped[str]
    message_to_client: Mapped[str | None]
    changed_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(Timestamp, server_default=func.now())
