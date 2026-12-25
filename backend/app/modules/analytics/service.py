"""Figures for the overview. Each one counts exactly what the list behind it shows, within what the reader may see."""

from datetime import date, datetime, timedelta
from decimal import Decimal
from typing import Any, Literal

from pydantic import BaseModel
from sqlalchemy import ColumnElement, func, literal_column, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.clock import company_zone, now, today
from app.modules.audit.models import ActivityLog
from app.modules.auth.actor import Actor
from app.modules.complaints.models import Complaint
from app.modules.conversations.subjects import complaints_open_to, requests_open_to
from app.modules.projects.models import Milestone, Project, Task
from app.modules.projects.policy import visible_to
from app.modules.projects.schemas import ProjectStatus, TaskStatus
from app.modules.projects.staff_schemas import ProjectCategory
from app.modules.requests.models import RequestStatusChange, ServiceRequest
from app.modules.requests.service import OPEN
from app.modules.reservations.models import Reservation
from app.modules.tasks.reading import late
from app.modules.users.models import Client, Employee, User

MONTHS = 12


class Counts(BaseModel):
    # Null for people who may not open the list behind the number.
    clients: int | None
    employees: int | None
    projects: int
    active_projects: int
    completed_projects: int
    pending_requests: int
    approved_requests: int
    upcoming_reservations: int
    unresolved_complaints: int
    tasks: int
    completed_tasks: int
    overdue_tasks: int


class Month(BaseModel):
    month: date
    received: int
    approved: int
    rejected: int


class ByProjectStatus(BaseModel):
    status: ProjectStatus
    count: int


class ByCategory(BaseModel):
    category: ProjectCategory
    count: int


class ByTaskStatus(BaseModel):
    status: TaskStatus
    count: int


class ProjectPace(BaseModel):
    reference: str
    title: str
    progress_pct: Decimal
    # How much of the planned time has passed. Null without dates.
    time_pct: Decimal | None
    deadline: date | None
    overdue_tasks: int


class Deadline(BaseModel):
    kind: Literal["project", "milestone", "task"]
    title: str
    due_on: date
    project_reference: str
    project_title: str
    task_id: int | None


class Event(BaseModel):
    action: str
    by: str | None
    entity_type: str | None
    entity_id: int | None
    reference: str | None
    created_at: datetime


class Overview(BaseModel):
    today: date
    counts: Counts
    requests_by_month: list[Month]
    projects_by_status: list[ByProjectStatus]
    projects_by_category: list[ByCategory]
    tasks_by_status: list[ByTaskStatus]
    pace: list[ProjectPace]
    deadlines: list[Deadline]
    # The log of everything that happened belongs to administrators.
    activity: list[Event] | None


async def _count(db: AsyncSession, model: Any, *where: ColumnElement[bool]) -> int:
    return await db.scalar(select(func.count()).select_from(model).where(*where)) or 0


def _projects(actor: Actor) -> ColumnElement[bool]:
    return visible_to(actor) & Project.archived_at.is_(None)


def _tasks(actor: Actor, *columns: Any) -> Any:
    return select(*columns).select_from(Task).join(Project, Project.id == Task.project_id).where(_projects(actor))


async def counts(db: AsyncSession, actor: Actor, day: date) -> Counts:
    admin, mine = actor.role == "ADMIN", _projects(actor)
    by_task = {s: n for s, n in await db.execute(_tasks(actor, Task.status, func.count()).group_by(Task.status))}
    hosted = Reservation.id.is_not(None) if admin else Reservation.host_employee_id == actor.employee_id
    coming = (Reservation.status.in_(("PENDING", "CONFIRMED")), func.lower(Reservation.during) > now())
    requests, remarks = requests_open_to(actor), complaints_open_to(actor)
    return Counts(
        clients=await _count(db, Client) if admin else None,
        employees=await db.scalar(
            select(func.count()).select_from(Employee).join(User, User.id == Employee.user_id).where(User.is_active)
        )
        if admin
        else None,
        projects=await _count(db, Project, mine),
        active_projects=await _count(db, Project, mine, Project.status == "IN_PROGRESS"),
        completed_projects=await _count(db, Project, mine, Project.status == "COMPLETED"),
        pending_requests=await _count(db, ServiceRequest, requests, ServiceRequest.status.in_(OPEN)),
        approved_requests=await _count(
            db, ServiceRequest, requests, ServiceRequest.status.in_(("APPROVED", "CONVERTED"))
        ),
        upcoming_reservations=await _count(db, Reservation, hosted, *coming),
        unresolved_complaints=await _count(db, Complaint, remarks, Complaint.status.not_in(("RESOLVED", "CLOSED"))),
        tasks=sum(by_task.values()),
        completed_tasks=by_task.get("COMPLETED", 0),
        overdue_tasks=await db.scalar(_tasks(actor, func.count()).where(late(day))) or 0,
    )


async def requests_by_month(db: AsyncSession, actor: Actor, day: date) -> list[Month]:
    """Received by the date of the request, decided by the date of the decision, in company time."""
    first = day.replace(day=1)
    months = [first]
    while len(months) < MONTHS:
        months.append((months[-1] - timedelta(days=1)).replace(day=1))
    zone = await company_zone(db)
    begin = datetime.combine(months[-1], datetime.min.time(), zone)

    def month(column: Any) -> Any:
        # Written out, so that the selected and the grouped expression are the same to PostgreSQL.
        local = func.timezone(literal_column(f"'{zone.key}'"), column)
        return func.date_trunc(literal_column("'month'"), local)

    received = month(ServiceRequest.created_at)
    new = await db.execute(
        select(received, func.count())
        .where(requests_open_to(actor), ServiceRequest.created_at >= begin)
        .group_by(received)
    )
    decided = month(RequestStatusChange.created_at)
    done = await db.execute(
        select(decided, RequestStatusChange.to_status, func.count(func.distinct(ServiceRequest.id)))
        .join(ServiceRequest, ServiceRequest.id == RequestStatusChange.request_id)
        .where(
            requests_open_to(actor),
            RequestStatusChange.created_at >= begin,
            RequestStatusChange.to_status.in_(("APPROVED", "REJECTED")),
        )
        .group_by(decided, RequestStatusChange.to_status)
    )
    found = {m: {"RECEIVED": 0, "APPROVED": 0, "REJECTED": 0} for m in months}
    for m, n in new:
        found[m.date()]["RECEIVED"] = n
    for m, status, n in done:
        found[m.date()][status] = n
    return [
        Month(month=m, received=f["RECEIVED"], approved=f["APPROVED"], rejected=f["REJECTED"])
        for m, f in sorted(found.items())
    ]


def elapsed(start: date | None, deadline: date | None, day: date) -> Decimal | None:
    """How much of the planned time has passed, in percent. Nothing without both dates."""
    if not start or not deadline:
        return None
    whole = max(1, (deadline - start).days)
    return Decimal(100 * min(max((day - start).days, 0), whole) / whole).quantize(Decimal("0.1"))


async def pace(db: AsyncSession, actor: Actor, day: date) -> list[ProjectPace]:
    behind = select(func.count()).where(Task.project_id == Project.id, late(day)).correlate(Project).scalar_subquery()
    rows = await db.execute(
        select(Project, behind)
        .where(_projects(actor), Project.status == "IN_PROGRESS")
        .order_by(Project.deadline.nulls_last(), Project.id)
        .limit(12)
    )
    return [
        ProjectPace(
            reference=p.reference, title=p.title, progress_pct=p.progress_pct, deadline=p.deadline,
            time_pct=elapsed(p.start_date, p.deadline, day), overdue_tasks=overdue,
        )
        for p, overdue in rows
    ]  # fmt: skip


async def deadlines(db: AsyncSession, actor: Actor, day: date) -> list[Deadline]:
    """The next three weeks."""
    until = day + timedelta(days=21)
    running = Project.status.not_in(("COMPLETED", "CANCELLED", "ON_HOLD"))
    tasks = await db.execute(
        _tasks(actor, Task.name, Task.deadline, Project.reference, Project.title, Task.id)
        .where(running, Task.status != "COMPLETED", Task.deadline.between(day, until))
        .order_by(Task.deadline, Task.id)
        .limit(20)
    )
    milestones = await db.execute(
        select(Milestone.title, Milestone.due_on, Project.reference, Project.title)
        .join(Project, Project.id == Milestone.project_id)
        .where(_projects(actor), running, Milestone.reached_on.is_(None), Milestone.due_on.between(day, until))
        .order_by(Milestone.due_on, Milestone.id)
        .limit(20)
    )
    projects = await db.execute(
        select(Project.title, Project.deadline, Project.reference, Project.title)
        .where(_projects(actor), running, Project.deadline.between(day, until))
        .order_by(Project.deadline, Project.id)
        .limit(20)
    )
    found = [
        Deadline(kind=kind, title=t, due_on=d, project_reference=r, project_title=p, task_id=None)
        for kind, rows in (("project", projects), ("milestone", milestones))
        for t, d, r, p in rows
    ]
    found += [
        Deadline(kind="task", title=t, due_on=d, project_reference=r, project_title=p, task_id=key)
        for t, d, r, p, key in tasks
    ]
    return sorted(found, key=lambda d: d.due_on)[:20]


async def activity(db: AsyncSession) -> list[Event]:
    rows = list(
        await db.execute(
            select(ActivityLog, User.full_name)
            .outerjoin(User, User.id == ActivityLog.user_id)
            .where(ActivityLog.action.not_like("session.%"), ActivityLog.action.not_like("auth.%"))
            .order_by(ActivityLog.id.desc())
            .limit(6)
        )
    )
    references: dict[tuple[str, int], str] = {}
    for kind, model in {
        "project": Project, "request": ServiceRequest, "complaint": Complaint, "reservation": Reservation,
    }.items():  # fmt: skip
        ids = {log.entity_id for log, _ in rows if log.entity_type == kind}
        for key, reference in await db.execute(select(model.id, model.reference).where(model.id.in_(ids))):
            references[kind, key] = reference
    return [
        Event(
            action=log.action,
            by=by,
            entity_type=log.entity_type,
            entity_id=log.entity_id,
            reference=references.get((log.entity_type, log.entity_id)) or log.changes.get("reference"),
            created_at=log.created_at,
        )
        for log, by in rows
    ]


async def overview(db: AsyncSession, actor: Actor) -> Overview:
    day, mine = await today(db), _projects(actor)
    by_status = await db.execute(select(Project.status, func.count()).where(mine).group_by(Project.status))
    by_category = await db.execute(
        select(Project.category, func.count()).where(mine).group_by(Project.category).order_by(func.count().desc())
    )
    by_task = await db.execute(_tasks(actor, Task.status, func.count()).group_by(Task.status))
    return Overview(
        today=day,
        counts=await counts(db, actor, day),
        requests_by_month=await requests_by_month(db, actor, day),
        projects_by_status=[ByProjectStatus(status=s, count=n) for s, n in by_status],
        projects_by_category=[ByCategory(category=c, count=n) for c, n in by_category],
        tasks_by_status=[ByTaskStatus(status=s, count=n) for s, n in by_task],
        pace=await pace(db, actor, day),
        deadlines=await deadlines(db, actor, day),
        activity=await activity(db) if actor.role == "ADMIN" else None,
    )
