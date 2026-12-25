from datetime import datetime
from typing import Literal

from pydantic import BaseModel

from app.core.inputs import Company, Input, Name, Phone, Place
from app.modules.auth.schemas import Language
from app.modules.complaints.schemas import ComplaintStatus
from app.modules.projects.schemas import ProjectStatus
from app.modules.requests.schemas import RequestStatus
from app.modules.reservations.schemas import ReservationStatus


class ClientRow(BaseModel):
    id: int
    user_id: int
    name: str
    company_name: str | None
    email: str
    phone: str | None
    is_active: bool
    # The address is confirmed and a password is set.
    is_open: bool
    is_demonstration: bool
    active_projects: int
    open_requests: int
    created_at: datetime


class OfRequest(BaseModel):
    reference: str
    location: str
    status: RequestStatus
    created_at: datetime


class OfProject(BaseModel):
    reference: str
    title: str
    status: ProjectStatus
    progress_pct: float
    is_archived: bool


class OfReservation(BaseModel):
    reference: str
    type_en: str
    type_fr: str
    start: datetime
    status: ReservationStatus


class OfComplaint(BaseModel):
    reference: str
    subject: str
    status: ComplaintStatus
    created_at: datetime


class Contact(BaseModel):
    """One message with this client, or one email the platform sent them."""

    kind: Literal["project", "request", "complaint"]
    reference: str
    author: str
    from_team: bool
    body: str
    created_at: datetime


class ClientDetail(ClientRow):
    address: str | None
    language: Language
    requests: list[OfRequest]
    projects: list[OfProject]
    reservations: list[OfReservation]
    complaints: list[OfComplaint]
    messages: list[Contact]
    can_edit: bool


class ClientEdit(Input):
    name: Name
    company_name: Company | None = None
    phone: Phone | None = None
    address: Place | None = None
    language: Language
