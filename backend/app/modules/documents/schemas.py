from datetime import datetime
from typing import Literal

from pydantic import BaseModel

from app.core.inputs import Input, Place

Category = Literal[
    "PLAN", "DRAWING", "CONTRACT", "QUOTATION", "INVOICE", "PROGRESS_REPORT", "INSPECTION", "PHOTOGRAPH", "ATTACHMENT"
]


class ClientDocument(BaseModel):
    id: int
    title: str
    category: Category
    mime_type: str
    size_bytes: int
    created_at: datetime


class ClientDocumentWithOwner(ClientDocument):
    owner: Literal["project", "request", "complaint"]
    owner_reference: str
    owner_title: str


class StaffDocument(ClientDocument):
    uploaded_by: str | None
    owner: Literal["project", "request", "complaint", "task"]
    owner_reference: str
    owner_title: str
    project_reference: str | None
    released_to_client_at: datetime | None
    # Files on a task are for the team only.
    can_release: bool
    can_edit: bool


class DocumentEdit(Input):
    title: Place
    category: Category
