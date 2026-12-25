"""What the website shows. Only the columns that this application reads; the tables have more."""

from datetime import date, datetime, time
from decimal import Decimal
from typing import Any

from sqlalchemy import ForeignKey, Identity, SmallInteger
from sqlalchemy.dialects.postgresql import CITEXT, JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base, Timestamp


class CompanySettings(Base):
    """One row, enforced by the database."""

    __tablename__ = "company_settings"
    id: Mapped[bool] = mapped_column(primary_key=True, default=True)
    name: Mapped[str]
    email: Mapped[str] = mapped_column(CITEXT)
    phone: Mapped[str]
    address: Mapped[str]
    latitude: Mapped[Decimal | None]
    longitude: Mapped[Decimal | None]
    social_links: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, default=list)
    figures: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, default=list)
    is_demonstration: Mapped[bool] = mapped_column(default=False)


class OpeningHours(Base):
    __tablename__ = "availability_rules"
    id: Mapped[int] = mapped_column(Identity(always=True), primary_key=True)
    # Hours of one employee are not those of the office.
    employee_id: Mapped[int | None]
    weekday: Mapped[int] = mapped_column(SmallInteger)
    starts: Mapped[time]
    ends: Mapped[time]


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


class Project(Base):
    __tablename__ = "projects"
    id: Mapped[int] = mapped_column(Identity(always=True), primary_key=True)
    slug: Mapped[str | None]
    title: Mapped[str]
    category: Mapped[str]
    location: Mapped[str]
    summary_en: Mapped[str]
    summary_fr: Mapped[str]
    status: Mapped[str]
    start_date: Mapped[date | None]
    deadline: Mapped[date | None]
    completed_on: Mapped[date | None]
    is_public: Mapped[bool]
    is_demonstration: Mapped[bool]
    archived_at: Mapped[datetime | None] = mapped_column(Timestamp)


class Rating(Base):
    """What the client of a finished house allowed us to show."""

    __tablename__ = "project_ratings"
    id: Mapped[int] = mapped_column(Identity(always=True), primary_key=True)
    project_id: Mapped[int] = mapped_column(ForeignKey("projects.id"))
    stars: Mapped[int]
    comment: Mapped[str | None]
    language: Mapped[str]
    public_name: Mapped[str | None]
    rated_at: Mapped[datetime] = mapped_column(Timestamp)
    published_at: Mapped[datetime | None] = mapped_column(Timestamp)
    is_demonstration: Mapped[bool] = mapped_column(default=False)
