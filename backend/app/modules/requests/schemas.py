from datetime import date, datetime, time
from decimal import Decimal
from typing import Annotated, Literal

from pydantic import BaseModel, Field, StringConstraints

from app.core.inputs import Body, Email, Input, Name, Note, Phone, Place
from app.modules.auth.schemas import Language
from app.modules.documents.schemas import ClientDocument, StaffDocument
from app.modules.quotations.schemas import ClientQuotation, StaffQuotation

RequestStatus = Literal["NEW", "UNDER_REVIEW", "INFO_REQUESTED", "APPROVED", "REJECTED", "CONVERTED", "CANCELLED"]


class RequestInput(Input):
    contact_name: Name
    contact_phone: Phone | None = None
    service: Annotated[str, StringConstraints(pattern=r"^[a-z-]{1,40}$")]
    construction_type: Name | None = None
    location: Place
    description: Body
    estimated_budget: Annotated[Decimal, Field(ge=0, max_digits=12, decimal_places=2)] | None = None
    desired_start: date | None = None
    # A wish in company time. Only the calendar can hold a time.
    preferred_date: date | None = None
    preferred_time: time | None = None
    additional_requirements: Body | None = None


class VisitorRequestInput(RequestInput):
    contact_email: Email
    language: Language = "en"


class Receipt(BaseModel):
    reference: str


class ClientRequest(BaseModel):
    reference: str
    service_code: str
    location: str
    status: RequestStatus
    created_at: datetime
    # A quotation waits for the client's answer.
    quotation_waiting: bool = False


class StatusStep(BaseModel):
    status: RequestStatus
    message: str | None
    created_at: datetime


class ClientRequestDetail(ClientRequest):
    contact_name: str
    contact_phone: str | None
    construction_type: str | None
    description: str
    additional_requirements: str | None
    estimated_budget: Decimal | None
    desired_start: date | None
    preferred_appointment: datetime | None
    # Set once the request has become a project.
    project_reference: str | None
    history: list[StatusStep]
    documents: list[ClientDocument]
    quotations: list[ClientQuotation]


class RequestReviewInput(Input):
    """Steps that commit the company to nothing. Approval and refusal have their own rules."""

    status: Literal["UNDER_REVIEW", "INFO_REQUESTED"]
    message: Note | None = None


class ServiceName(BaseModel):
    code: str
    name_en: str
    name_fr: str


class StaffRequest(BaseModel):
    reference: str
    service: ServiceName
    contact_name: str
    company_name: str | None
    has_account: bool
    location: str
    status: RequestStatus
    estimated_budget: Decimal | None
    manager_name: str | None
    is_demonstration: bool
    created_at: datetime


class StaffStep(StatusStep):
    changed_by: str | None


RequestAction = Literal["review", "ask", "approve", "reject", "assign", "convert", "quote"]


class StaffRequestDetail(StaffRequest):
    client_id: int | None
    contact_email: str
    contact_phone: str | None
    construction_type: str | None
    description: str
    additional_requirements: str | None
    desired_start: date | None
    preferred_appointment: datetime | None
    manager_id: int | None
    project_reference: str | None
    history: list[StaffStep]
    documents: list[StaffDocument]
    quotations: list[StaffQuotation]
    version: int
    # What this person can do with the request as it stands.
    actions: list[RequestAction]


class DecisionInput(Input):
    message: Note | None = None
    version: int


class AssignInput(Input):
    employee_id: int | None
