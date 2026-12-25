from datetime import datetime
from decimal import Decimal

from sqlalchemy import ForeignKey, Identity, Numeric, SmallInteger, func
from sqlalchemy.dialects.postgresql import ARRAY, CITEXT, TEXT
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.db import Base, Timestamp


class Role(Base):
    __tablename__ = "roles"
    id: Mapped[int] = mapped_column(SmallInteger, primary_key=True)
    code: Mapped[str]


class User(Base):
    __tablename__ = "users"
    id: Mapped[int] = mapped_column(Identity(always=True), primary_key=True)
    role_id: Mapped[int] = mapped_column(ForeignKey("roles.id"))
    email: Mapped[str] = mapped_column(CITEXT)
    full_name: Mapped[str]
    password_hash: Mapped[str | None]
    language: Mapped[str] = mapped_column(default="en")
    email_verified_at: Mapped[datetime | None] = mapped_column(Timestamp)
    is_active: Mapped[bool] = mapped_column(default=True)
    is_demonstration: Mapped[bool] = mapped_column(default=False)
    created_at: Mapped[datetime] = mapped_column(Timestamp, server_default=func.now())
    role: Mapped[Role] = relationship(lazy="joined", innerjoin=True)


class Client(Base):
    __tablename__ = "clients"
    id: Mapped[int] = mapped_column(Identity(always=True), primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    company_name: Mapped[str | None]
    phone: Mapped[str | None]
    address: Mapped[str | None]
    created_at: Mapped[datetime] = mapped_column(Timestamp, server_default=func.now())


class Employee(Base):
    __tablename__ = "employees"
    id: Mapped[int] = mapped_column(Identity(always=True), primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    job_title: Mapped[str]
    phone: Mapped[str | None]
    skills: Mapped[list[str]] = mapped_column(ARRAY(TEXT), default=list)
    weekly_capacity_hours: Mapped[Decimal] = mapped_column(Numeric(4, 1), server_default="40")
    takes_appointments: Mapped[bool] = mapped_column(default=False)
