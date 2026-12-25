from datetime import datetime
from typing import Literal

from pydantic import BaseModel

from app.core.inputs import Body, Input, Reference, Title
from app.modules.documents.schemas import ClientDocument, StaffDocument

ComplaintCategory = Literal[
    "REMARK", "COMPLAINT", "TECHNICAL_ISSUE", "SERVICE_FEEDBACK", "SUGGESTION", "PROJECT_PROBLEM"
]
ComplaintStatus = Literal["NEW", "UNDER_REVIEW", "IN_PROGRESS", "RESOLVED", "CLOSED"]


class ComplaintInput(Input):
    category: ComplaintCategory
    subject: Title
    description: Body
    project: Reference | None = None


class ClientComplaint(BaseModel):
    reference: str
    category: ComplaintCategory
    subject: str
    status: ComplaintStatus
    project_reference: str | None
    project_title: str | None
    created_at: datetime


class ComplaintStep(BaseModel):
    status: ComplaintStatus
    created_at: datetime


class ClientComplaintDetail(ClientComplaint):
    description: str
    history: list[ComplaintStep]
    documents: list[ClientDocument]


class ComplaintStatusInput(Input):
    status: ComplaintStatus
    version: int


class StaffComplaint(ClientComplaint):
    client_id: int
    client_name: str
    assignee_id: int | None
    assignee_name: str | None
    is_demonstration: bool


class StaffComplaintStep(ComplaintStep):
    changed_by: str | None


class StaffComplaintDetail(StaffComplaint):
    description: str
    client_email: str
    client_phone: str | None
    history: list[StaffComplaintStep]
    documents: list[StaffDocument]
    version: int
    next: list[ComplaintStatus]
    # Category and assignee are decided by administrators and by the managers of the project.
    can_sort: bool


class ComplaintEdit(Input):
    category: ComplaintCategory
    assignee_id: int | None = None
    version: int
