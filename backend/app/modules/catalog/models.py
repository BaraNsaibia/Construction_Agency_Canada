from datetime import datetime
from decimal import Decimal
from typing import Any

from sqlalchemy import func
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
    currency: Mapped[str] = mapped_column(default="CAD")
    time_zone: Mapped[str] = mapped_column(default="America/Toronto")
    social_links: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, default=list)
    figures: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, default=list)
    is_demonstration: Mapped[bool] = mapped_column(default=False)
    updated_at: Mapped[datetime] = mapped_column(Timestamp, server_default=func.now())
