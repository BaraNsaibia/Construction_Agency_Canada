from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import ForeignKey, Identity, Numeric, func
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base, Timestamp


class Project(Base):
    __tablename__ = "projects"
    id: Mapped[int] = mapped_column(Identity(always=True), primary_key=True)
    reference: Mapped[str] = mapped_column(server_default=func.next_reference())
    slug: Mapped[str | None]
    client_id: Mapped[int | None] = mapped_column(ForeignKey("clients.id"))
    source_request_id: Mapped[int | None] = mapped_column(ForeignKey("service_requests.id"))
    service_id: Mapped[int | None] = mapped_column(ForeignKey("services.id"))
    title: Mapped[str]
    category: Mapped[str]
    location: Mapped[str]
    description: Mapped[str] = mapped_column(default="")
    summary_en: Mapped[str] = mapped_column(default="")
    summary_fr: Mapped[str] = mapped_column(default="")
    status: Mapped[str] = mapped_column(default="PLANNING")
    budget: Mapped[Decimal | None] = mapped_column(Numeric(14, 2))
    start_date: Mapped[date | None]
    deadline: Mapped[date | None]
    completed_on: Mapped[date | None]
    progress_pct: Mapped[Decimal] = mapped_column(Numeric(5, 2), server_default="0")
    progress_override_pct: Mapped[Decimal | None] = mapped_column(Numeric(5, 2))
    progress_override_reason: Mapped[str | None]
    is_public: Mapped[bool] = mapped_column(default=False)
    cover_document_id: Mapped[int | None]
    is_demonstration: Mapped[bool] = mapped_column(default=False)
    archived_at: Mapped[datetime | None] = mapped_column(Timestamp)
    version: Mapped[int] = mapped_column(server_default="1")
    created_at: Mapped[datetime] = mapped_column(Timestamp, server_default=func.now())


class ProjectMember(Base):
    __tablename__ = "project_members"
    project_id: Mapped[int] = mapped_column(ForeignKey("projects.id"), primary_key=True)
    employee_id: Mapped[int] = mapped_column(ForeignKey("employees.id"), primary_key=True)
    role: Mapped[str]
    created_at: Mapped[datetime] = mapped_column(Timestamp, server_default=func.now())


class Milestone(Base):
    __tablename__ = "project_milestones"
    id: Mapped[int] = mapped_column(Identity(always=True), primary_key=True)
    project_id: Mapped[int] = mapped_column(ForeignKey("projects.id"))
    title: Mapped[str]
    due_on: Mapped[date]
    reached_on: Mapped[date | None]
    client_visible: Mapped[bool] = mapped_column(default=False)


class ProjectUpdate(Base):
    __tablename__ = "project_updates"
    id: Mapped[int] = mapped_column(Identity(always=True), primary_key=True)
    project_id: Mapped[int] = mapped_column(ForeignKey("projects.id"))
    author_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    title: Mapped[str]
    body: Mapped[str]
    released_to_client_at: Mapped[datetime | None] = mapped_column(Timestamp)
    created_at: Mapped[datetime] = mapped_column(Timestamp, server_default=func.now())


class Task(Base):
    __tablename__ = "tasks"
    id: Mapped[int] = mapped_column(Identity(always=True), primary_key=True)
    project_id: Mapped[int] = mapped_column(ForeignKey("projects.id"))
    milestone_id: Mapped[int | None] = mapped_column(ForeignKey("project_milestones.id"))
    assignee_id: Mapped[int | None] = mapped_column(ForeignKey("employees.id"))
    name: Mapped[str]
    description: Mapped[str] = mapped_column(default="")
    status: Mapped[str] = mapped_column(default="TODO")
    blocked_reason: Mapped[str | None]
    priority: Mapped[str] = mapped_column(default="NORMAL")
    start_date: Mapped[date | None]
    deadline: Mapped[date | None]
    completed_on: Mapped[date | None]
    completion_pct: Mapped[int] = mapped_column(default=0)
    estimated_hours: Mapped[Decimal | None] = mapped_column(Numeric(7, 1))
    weight: Mapped[Decimal | None] = mapped_column(Numeric(8, 2))
    client_visible: Mapped[bool] = mapped_column(default=False)
    due_notice_for: Mapped[date | None]
    late_notice_for: Mapped[date | None]
    version: Mapped[int] = mapped_column(server_default="1")
    created_at: Mapped[datetime] = mapped_column(Timestamp, server_default=func.now())


class TaskDependency(Base):
    """The successor waits for the predecessor. Both belong to one project, and the database refuses circles."""

    __tablename__ = "task_dependencies"
    predecessor_id: Mapped[int] = mapped_column(ForeignKey("tasks.id"), primary_key=True)
    successor_id: Mapped[int] = mapped_column(ForeignKey("tasks.id"), primary_key=True)
    project_id: Mapped[int] = mapped_column(ForeignKey("projects.id"))


class ProgressRecord(Base):
    __tablename__ = "project_progress_history"
    id: Mapped[int] = mapped_column(Identity(always=True), primary_key=True)
    project_id: Mapped[int] = mapped_column(ForeignKey("projects.id"))
    progress_pct: Mapped[Decimal] = mapped_column(Numeric(5, 2))
    is_override: Mapped[bool]
    reason: Mapped[str | None]
    changed_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(Timestamp, server_default=func.now())


class CostEntry(Base):
    __tablename__ = "cost_entries"
    id: Mapped[int] = mapped_column(Identity(always=True), primary_key=True)
    project_id: Mapped[int] = mapped_column(ForeignKey("projects.id"))
    task_id: Mapped[int | None] = mapped_column(ForeignKey("tasks.id"))
    category: Mapped[str]
    description: Mapped[str]
    amount: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    incurred_on: Mapped[date]
    recorded_by: Mapped[int] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(Timestamp, server_default=func.now())
