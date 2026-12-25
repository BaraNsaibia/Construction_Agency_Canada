"""Projects as the team sees them. Money is a separate part, filled only for whoever runs the project."""

from datetime import date, datetime
from decimal import Decimal
from typing import Annotated, Literal

from pydantic import BaseModel, Field, StringConstraints, model_validator

from app.core.inputs import Body, Input, Note, Place, Title
from app.modules.projects.schemas import ClientLevel, ProjectStatus, StaffProject, TaskStatus
from app.modules.ratings.schemas import ProjectRating

ProjectCategory = Literal["house", "townhouse", "cottage", "renovation"]
CostCategory = Literal["MATERIAL", "LABOUR", "EQUIPMENT", "SUBCONTRACT", "OTHER"]
MemberRole = Literal["MANAGER", "MEMBER"]
ServiceCode = Annotated[str, StringConstraints(pattern=r"^[a-z-]{1,40}$")]
Budget = Annotated[Decimal, Field(ge=0, max_digits=14, decimal_places=2)]


class Dated(Input):
    start_date: date | None = None
    deadline: date | None = None

    @model_validator(mode="after")
    def in_order(self) -> "Dated":
        if self.start_date and self.deadline and self.deadline < self.start_date:
            raise ValueError("the deadline is before the start")
        return self


class ProjectInput(Dated):
    title: Title
    category: ProjectCategory
    location: Place
    description: Body | None = None
    service: ServiceCode | None = None
    budget: Budget | None = None


class NewProject(ProjectInput):
    client_id: int | None = None
    manager_id: int | None = None


class ConvertInput(ProjectInput):
    manager_id: int | None = None
    version: int


class ProjectEdit(ProjectInput):
    client_id: int | None = None
    version: int


class StatusInput(Input):
    status: ProjectStatus
    version: int


class ProgressInput(Input):
    """A figure set by hand, with the reason. Without a figure, the tasks decide again."""

    progress_pct: Annotated[Decimal, Field(ge=0, le=100, max_digits=5, decimal_places=2)] | None
    reason: Note | None = None


class DeleteInput(Input):
    # Typing the reference shows that this is the project they mean.
    reference: str
    version: int


class MemberInput(Input):
    role: MemberRole


class MilestoneInput(Input):
    title: Title
    due_on: date
    reached_on: date | None = None
    client_visible: bool = False


class UpdateInput(Input):
    title: Title
    body: Body
    release: bool = False


class CostInput(Input):
    category: CostCategory
    description: Place
    amount: Annotated[Decimal, Field(max_digits=12, decimal_places=2)]
    incurred_on: date
    task_id: int | None = None


class ProjectRow(StaffProject):
    manager_name: str | None
    overdue_tasks: int
    open_tasks: int
    is_archived: bool
    is_public: bool
    # Null for people who do not run this project.
    budget: Decimal | None


class ProjectClient(BaseModel):
    id: int
    name: str
    company_name: str | None
    email: str
    phone: str | None


class Member(BaseModel):
    employee_id: int
    name: str
    job_title: str
    role: MemberRole
    open_tasks: int
    is_active: bool


class MilestoneOut(BaseModel):
    id: int
    title: str
    due_on: date
    reached_on: date | None
    client_visible: bool


class UpdateOut(BaseModel):
    id: int
    title: str
    body: str
    author: str
    created_at: datetime
    released_to_client_at: datetime | None


class ProgressStep(BaseModel):
    progress_pct: Decimal
    is_override: bool
    reason: str | None
    changed_by: str | None
    created_at: datetime


class TaskCount(BaseModel):
    status: TaskStatus
    count: int


class ProjectDetail(ProjectRow):
    description: str
    completed_on: date | None
    service: ServiceCode | None
    client: ProjectClient | None
    request_reference: str | None
    members: list[Member]
    milestones: list[MilestoneOut]
    updates: list[UpdateOut]
    levels: list[ClientLevel]
    task_counts: list[TaskCount]
    progress_override_pct: Decimal | None
    progress_override_reason: str | None
    progress_history: list[ProgressStep]
    has_model: bool
    # Null for people who do not run this project.
    rating: ProjectRating | None
    version: int
    can_manage: bool
    can_delete: bool


class CostEntryOut(BaseModel):
    id: int
    category: CostCategory
    description: str
    amount: Decimal
    incurred_on: date
    task_name: str | None
    recorded_by: str
    created_at: datetime


class CostTotal(BaseModel):
    category: CostCategory
    amount: Decimal


class ProjectCosts(BaseModel):
    budget: Decimal | None
    spent: Decimal
    by_category: list[CostTotal]
    entries: list[CostEntryOut]
