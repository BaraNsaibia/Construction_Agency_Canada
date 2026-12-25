from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import Computed, ForeignKey, Identity, Numeric, SmallInteger, func
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base, Timestamp


class CostItem(Base):
    """A price reference. Estimates and quotations copy the price, so later changes never rewrite them."""

    __tablename__ = "cost_items"
    id: Mapped[int] = mapped_column(Identity(always=True), primary_key=True)
    code: Mapped[str]
    name: Mapped[str]
    category: Mapped[str]
    unit: Mapped[str]
    unit_price: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    source: Mapped[str]
    priced_on: Mapped[date]
    is_active: Mapped[bool] = mapped_column(default=True)
    is_demonstration: Mapped[bool] = mapped_column(default=False)


class Quotation(Base):
    __tablename__ = "quotations"
    id: Mapped[int] = mapped_column(Identity(always=True), primary_key=True)
    reference: Mapped[str] = mapped_column(server_default=func.next_reference())
    request_id: Mapped[int] = mapped_column(ForeignKey("service_requests.id"))
    status: Mapped[str] = mapped_column(default="DRAFT")
    is_preliminary: Mapped[bool]
    tax_rate: Mapped[Decimal] = mapped_column(Numeric(6, 5))
    notes: Mapped[str | None]
    valid_until: Mapped[date | None]
    created_by: Mapped[int] = mapped_column(ForeignKey("users.id"))
    issued_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    issued_at: Mapped[datetime | None] = mapped_column(Timestamp)
    answered_at: Mapped[datetime | None] = mapped_column(Timestamp)
    version: Mapped[int] = mapped_column(server_default="1")
    created_at: Mapped[datetime] = mapped_column(Timestamp, server_default=func.now())


class QuotationLine(Base):
    __tablename__ = "quotation_lines"
    id: Mapped[int] = mapped_column(Identity(always=True), primary_key=True)
    quotation_id: Mapped[int] = mapped_column(ForeignKey("quotations.id"))
    cost_item_id: Mapped[int | None] = mapped_column(ForeignKey("cost_items.id"))
    position: Mapped[int] = mapped_column(SmallInteger)
    description: Mapped[str]
    quantity: Mapped[Decimal] = mapped_column(Numeric(12, 3))
    unit: Mapped[str]
    unit_price: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    total: Mapped[Decimal] = mapped_column(Numeric(14, 2), Computed("round(quantity * unit_price, 2)"), nullable=True)
