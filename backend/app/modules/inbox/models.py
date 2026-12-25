"""The two kinds of messages that the form of the website sends."""

from datetime import datetime

from sqlalchemy import ForeignKey, Identity, func
from sqlalchemy.dialects.postgresql import CITEXT
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base, Timestamp


class ServiceRequest(Base):
    """Somebody asks for a quote."""

    __tablename__ = "service_requests"
    id: Mapped[int] = mapped_column(Identity(always=True), primary_key=True)
    reference: Mapped[str] = mapped_column(server_default=func.next_reference())
    service_id: Mapped[int] = mapped_column(ForeignKey("services.id"))
    contact_name: Mapped[str]
    contact_email: Mapped[str] = mapped_column(CITEXT)
    contact_phone: Mapped[str | None]
    location: Mapped[str]
    description: Mapped[str]
    is_demonstration: Mapped[bool] = mapped_column(default=False)
    handled_at: Mapped[datetime | None] = mapped_column(Timestamp)
    handled_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(Timestamp, server_default=func.now())


class ContactSubmission(Base):
    """Somebody asks a question."""

    __tablename__ = "contact_submissions"
    id: Mapped[int] = mapped_column(Identity(always=True), primary_key=True)
    name: Mapped[str]
    email: Mapped[str] = mapped_column(CITEXT)
    phone: Mapped[str | None]
    message: Mapped[str]
    handled_at: Mapped[datetime | None] = mapped_column(Timestamp)
    handled_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(Timestamp, server_default=func.now())
