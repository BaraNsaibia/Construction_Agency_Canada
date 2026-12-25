from datetime import date, datetime
from decimal import Decimal
from typing import Annotated, Literal

from pydantic import BaseModel, Field, StringConstraints

from app.core.inputs import Body, Input, Place

QuotationStatus = Literal["DRAFT", "ISSUED", "ACCEPTED", "DECLINED", "EXPIRED"]
Unit = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=20)]
ItemCode = Annotated[str, StringConstraints(pattern=r"^[A-Z0-9][A-Z0-9-]{0,29}$")]
# GST of 5 % and Quebec sales tax of 9.975 %. A quotation can state another rate.
TAX_RATE = Decimal("0.14975")


class LineInput(Input):
    description: Place
    quantity: Annotated[Decimal, Field(gt=0, max_digits=12, decimal_places=3)]
    unit: Unit
    unit_price: Annotated[Decimal, Field(ge=0, max_digits=12, decimal_places=2)]
    cost_item: ItemCode | None = None


class QuotationInput(Input):
    is_preliminary: bool = True
    tax_rate: Annotated[Decimal, Field(ge=0, le=1, max_digits=6, decimal_places=5)] = TAX_RATE
    notes: Body | None = None
    valid_until: date | None = None
    lines: Annotated[list[LineInput], Field(max_length=100)] = []


class QuotationEdit(QuotationInput):
    version: int


class Line(BaseModel):
    description: str
    quantity: Decimal
    unit: str
    unit_price: Decimal
    total: Decimal


class StaffLine(Line):
    cost_item: str | None


class ClientQuotation(BaseModel):
    reference: str
    status: QuotationStatus
    is_preliminary: bool
    notes: str | None
    valid_until: date | None
    issued_at: datetime | None
    answered_at: datetime | None
    lines: list[Line]
    subtotal: Decimal
    tax_rate: Decimal
    tax: Decimal
    total: Decimal
    # Only an official quotation that is still valid can be accepted or declined.
    can_answer: bool


class StaffQuotation(BaseModel):
    reference: str
    request_reference: str
    location: str
    contact_name: str
    has_account: bool
    status: QuotationStatus
    is_preliminary: bool
    total: Decimal
    valid_until: date | None
    created_at: datetime
    issued_at: datetime | None


class StaffQuotationDetail(StaffQuotation):
    notes: str | None
    lines: list[StaffLine]
    subtotal: Decimal
    tax_rate: Decimal
    tax: Decimal
    created_by: str
    issued_by: str | None
    answered_at: datetime | None
    version: int
    can_edit: bool
    can_issue: bool
