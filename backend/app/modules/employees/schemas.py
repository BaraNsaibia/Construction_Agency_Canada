from datetime import date, datetime
from decimal import Decimal
from typing import Annotated

from pydantic import BaseModel, Field, StringConstraints

from app.core.inputs import Input, Name, Phone
from app.modules.projects.schemas import ProjectStatus
from app.modules.projects.staff_schemas import MemberRole
from app.modules.tasks.schemas import TaskRow
from app.modules.users.schemas import StaffRole

Skill = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=60)]


class Week(BaseModel):
    monday: date
    # Hours of unfinished work with an estimate, spread over the working days up to each deadline.
    hours: Decimal


class EmployeeRow(BaseModel):
    id: int
    user_id: int
    name: str
    job_title: str
    role: StaffRole
    email: str
    phone: str | None
    skills: list[str]
    weekly_capacity_hours: Decimal
    takes_appointments: bool
    is_active: bool
    is_open: bool
    is_demonstration: bool
    projects: int
    open_tasks: int
    late_tasks: int
    this_week: Decimal
    # Work that cannot be planned: no estimate, or no deadline.
    unplanned_tasks: int


class OnProject(BaseModel):
    reference: str
    title: str
    status: ProjectStatus
    role: MemberRole


class Appointment(BaseModel):
    reference: str
    type_en: str
    type_fr: str
    start: datetime
    end: datetime


class EmployeeDetail(EmployeeRow):
    created_at: datetime
    weeks: list[Week]
    on_projects: list[OnProject]
    tasks: list[TaskRow]
    appointments: list[Appointment]
    can_edit: bool


class EmployeeEdit(Input):
    name: Name
    job_title: Name
    phone: Phone | None = None
    skills: Annotated[list[Skill], Field(max_length=30)] = []
    weekly_capacity_hours: Annotated[Decimal, Field(ge=0, le=80, max_digits=4, decimal_places=1)]
    takes_appointments: bool
