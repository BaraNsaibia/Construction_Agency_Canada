"""Clients and staff get different shapes. A client shape never has a private field to forget."""

from datetime import date, datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel

from app.modules.documents.schemas import ClientDocument
from app.modules.ratings.schemas import ClientRating, Stars

ProjectStatus = Literal["PLANNING", "APPROVED", "IN_PROGRESS", "ON_HOLD", "COMPLETED", "CANCELLED"]
TaskStatus = Literal["TODO", "IN_PROGRESS", "UNDER_REVIEW", "COMPLETED", "BLOCKED"]


class ClientProject(BaseModel):
    reference: str
    title: str
    location: str
    status: ProjectStatus
    progress_pct: Decimal
    start_date: date | None
    deadline: date | None
    is_demonstration: bool


class ClientProjectRow(ClientProject):
    can_rate: bool
    stars: Stars | None


class ClientMilestone(BaseModel):
    title: str
    due_on: date
    reached_on: date | None


class ClientTask(BaseModel):
    name: str
    status: TaskStatus
    start_date: date | None
    deadline: date | None
    completed_on: date | None


class ClientUpdate(BaseModel):
    title: str
    body: str
    released_at: datetime


class ClientLevel(BaseModel):
    """How far the work on one level of the building is. Level -1 is the foundation."""

    level: int
    completion_pct: Decimal


class ClientProjectDetail(ClientProject):
    description: str
    manager_name: str | None
    levels: list[ClientLevel]
    updates: list[ClientUpdate]
    documents: list[ClientDocument]
    milestones: list[ClientMilestone]
    tasks: list[ClientTask]
    can_rate: bool
    rating: ClientRating | None


class StaffProject(ClientProject):
    category: str
    client_name: str | None
    membership: Literal["MANAGER", "MEMBER"] | None
