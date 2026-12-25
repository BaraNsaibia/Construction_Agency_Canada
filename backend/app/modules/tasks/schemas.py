from datetime import date, datetime
from decimal import Decimal
from typing import Annotated, Literal

from pydantic import BaseModel, Field

from app.core.inputs import Body, Input, Note, Reference, Title
from app.modules.documents.schemas import StaffDocument
from app.modules.projects.schemas import TaskStatus

Priority = Literal["LOW", "NORMAL", "HIGH", "URGENT"]
Percent = Annotated[int, Field(ge=0, le=100)]
Hours = Annotated[Decimal, Field(ge=0, max_digits=7, decimal_places=1)]
Weight = Annotated[Decimal, Field(gt=0, max_digits=8, decimal_places=2)]


class TaskInput(Input):
    name: Title
    description: Body | None = None
    milestone_id: int | None = None
    assignee_id: int | None = None
    priority: Priority = "NORMAL"
    start_date: date | None = None
    deadline: date | None = None
    estimated_hours: Hours | None = None
    # Without a weight, the planned days decide how much the task counts.
    weight: Weight | None = None
    client_visible: bool = False
    # Tasks that must be completed before this one can be.
    predecessors: Annotated[list[int], Field(max_length=50)] = []


class NewTask(TaskInput):
    project: Reference


class TaskEdit(TaskInput):
    """Only the fields that are sent change."""

    name: Title = ""
    version: int


class TaskMove(Input):
    status: TaskStatus
    completion_pct: Percent | None = None
    blocked_reason: Note | None = None
    version: int


class TaskRow(BaseModel):
    id: int
    name: str
    project_reference: str
    project_title: str
    assignee_id: int | None
    assignee_name: str | None
    status: TaskStatus
    blocked_reason: str | None
    priority: Priority
    start_date: date | None
    deadline: date | None
    completed_on: date | None
    completion_pct: int
    is_late: bool
    client_visible: bool
    version: int
    # Change what the task is, and complete it.
    can_manage: bool
    # Report on it, up to the point where a manager checks it.
    can_report: bool


class TaskName(BaseModel):
    id: int
    name: str
    status: TaskStatus


class TaskStep(BaseModel):
    action: str
    by: str | None
    before: TaskStatus | None
    after: TaskStatus | None
    created_at: datetime


class TaskDetail(TaskRow):
    description: str
    milestone_id: int | None
    milestone_title: str | None
    estimated_hours: Decimal | None
    weight: Decimal | None
    predecessors: list[TaskName]
    successors: list[TaskName]
    documents: list[StaffDocument]
    history: list[TaskStep]
    building_parts: int


class ScheduledTask(TaskRow):
    milestone_id: int | None
    predecessors: list[int]


class ScheduledMilestone(BaseModel):
    id: int
    title: str
    due_on: date
    reached_on: date | None


class Schedule(BaseModel):
    today: date
    start_date: date | None
    deadline: date | None
    tasks: list[ScheduledTask]
    milestones: list[ScheduledMilestone]
    can_manage: bool
