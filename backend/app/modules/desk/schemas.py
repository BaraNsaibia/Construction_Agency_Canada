from typing import Literal

from pydantic import BaseModel

from app.core.paging import Page
from app.modules.catalog.schemas import Enquiry
from app.modules.complaints.schemas import StaffComplaint
from app.modules.ratings.schemas import StaffRating
from app.modules.requests.schemas import StaffRequest
from app.modules.reservations.schemas import StaffReservation
from app.modules.tasks.schemas import TaskRow


class Desk(BaseModel):
    """What waits for a decision or an answer: the first of each kind, and how many there are in all."""

    # Null for people who may not open the list behind it.
    requests: Page[StaffRequest] | None
    reservations: Page[StaffReservation]
    complaints: Page[StaffComplaint]
    reviews: Page[TaskRow] | None
    ratings: Page[StaffRating] | None
    enquiries: Page[Enquiry] | None
    unassigned: int | None
    approvals: int | None
    late_tasks: int


HitKind = Literal["project", "request", "quotation", "client", "employee", "complaint", "task"]


class Hit(BaseModel):
    kind: HitKind
    # What the address of the record ends with: its reference, or its number.
    key: str
    title: str
    detail: str
