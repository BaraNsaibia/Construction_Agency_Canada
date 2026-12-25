"""Tasks as lists, boards, calendars and schedules read them."""

from datetime import date
from typing import Any

from sqlalchemy import ColumnElement, func, or_, select, text
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.core.clock import today
from app.core.db import fetch_page
from app.core.errors import not_found
from app.core.paging import Page, PageQuery, like, ordered
from app.modules.audit.models import ActivityLog
from app.modules.auth.actor import Actor
from app.modules.documents import staff as documents
from app.modules.projects.models import Milestone, Project, Task, TaskDependency
from app.modules.projects.policy import managed_by, visible_to
from app.modules.tasks.schemas import (
    Schedule,
    ScheduledMilestone,
    ScheduledTask,
    TaskDetail,
    TaskName,
    TaskRow,
    TaskStep,
)
from app.modules.users.models import Employee, User

PRIORITY = func.array_position(text("ARRAY['LOW', 'NORMAL', 'HIGH', 'URGENT']"), Task.priority)
STATUS = func.array_position(text("ARRAY['BLOCKED', 'TODO', 'IN_PROGRESS', 'UNDER_REVIEW', 'COMPLETED']"), Task.status)


def late(day: date) -> ColumnElement[bool]:
    return (Task.status != "COMPLETED") & (Task.deadline < day)


def _query(actor: Actor) -> Any:
    return (
        select(Task, Project, User.full_name, managed_by(actor))
        .join(Project, Project.id == Task.project_id)
        .outerjoin(Employee, Employee.id == Task.assignee_id)
        .outerjoin(User, User.id == Employee.user_id)
        .where(visible_to(actor))
    )


def _row(actor: Actor, day: date, t: Task, p: Project, assignee: str | None, manages: bool) -> dict[str, Any]:
    plain = ("id", "name", "assignee_id", "status", "blocked_reason", "priority", "start_date", "deadline",
             "completed_on", "completion_pct", "client_visible", "version")  # fmt: skip
    manage = manages and p.archived_at is None
    return {name: getattr(t, name) for name in plain} | {
        "project_reference": p.reference,
        "project_title": p.title,
        "assignee_name": assignee,
        "is_late": t.status != "COMPLETED" and t.deadline is not None and t.deadline < day,
        "can_manage": manage,
        "can_report": manage or (t.assignee_id == actor.employee_id and t.status != "COMPLETED"),
    }


async def list_all(
    db: AsyncSession, actor: Actor, paging: PageQuery, q: str, project: str | None, assignee: int | None, mine: bool,
    unassigned: bool, status: list[str], priority: str | None, only_late: bool, first: date | None, last: date | None,
    sort: str,
) -> Page[TaskRow]:  # fmt: skip
    day = await today(db)
    query = _query(actor).where(Project.archived_at.is_(None))
    if q:
        term = like(q)
        query = query.where(or_(Task.name.ilike(term), Project.title.ilike(term), User.full_name.ilike(term)))
    if project:
        query = query.where(Project.reference == project)
    if mine:
        query = query.where(Task.assignee_id == actor.employee_id)
    elif unassigned:
        query = query.where(Task.assignee_id.is_(None))
    elif assignee:
        query = query.where(Task.assignee_id == assignee)
    if status:
        query = query.where(Task.status.in_(status))
    if priority:
        query = query.where(Task.priority == priority)
    if only_late:
        query = query.where(late(day))
    # Anything that touches the period, for calendars.
    if first:
        query = query.where(func.coalesce(Task.deadline, Task.start_date) >= first)
    if last:
        query = query.where(func.coalesce(Task.start_date, Task.deadline) <= last)
    columns = {
        "created_at": Task.created_at, "name": Task.name, "deadline": Task.deadline, "start_date": Task.start_date,
        "priority": PRIORITY, "status": STATUS, "completion_pct": Task.completion_pct, "project": Project.title,
        "assignee": User.full_name,
    }  # fmt: skip
    rows, total = await fetch_page(db, ordered(query, sort, columns, Task.id), paging.page, paging.size)
    items = [TaskRow(**_row(actor, day, *row)) for row in rows]
    return Page(items=items, page=paging.page, page_size=paging.size, total=total)


async def rows_of(db: AsyncSession, actor: Actor, condition: ColumnElement[bool]) -> list[TaskRow]:
    day = await today(db)
    rows = await db.execute(_query(actor).where(condition).order_by(Task.start_date.nulls_last(), Task.id))
    return [TaskRow(**_row(actor, day, *row)) for row in rows]


async def schedule(db: AsyncSession, actor: Actor, reference: str) -> Schedule:
    project = (
        await db.execute(select(Project, managed_by(actor)).where(Project.reference == reference, visible_to(actor)))
    ).one_or_none()
    if project is None:
        raise not_found()
    p, manages = project
    day = await today(db)
    waiting: dict[int, list[int]] = {}
    links = select(TaskDependency.predecessor_id, TaskDependency.successor_id).where(TaskDependency.project_id == p.id)
    for before, after in await db.execute(links):
        waiting.setdefault(after, []).append(before)
    rows = await db.execute(
        _query(actor)
        .where(Task.project_id == p.id)
        .order_by(func.coalesce(Task.start_date, Task.deadline).nulls_last(), Task.deadline, Task.id)
    )
    milestones = await db.scalars(
        select(Milestone).where(Milestone.project_id == p.id).order_by(Milestone.due_on, Milestone.id)
    )
    return Schedule(
        today=day,
        start_date=p.start_date,
        deadline=p.deadline,
        tasks=[
            ScheduledTask(
                **_row(actor, day, *row), milestone_id=row[0].milestone_id, predecessors=waiting.get(row[0].id, [])
            )
            for row in rows
        ],
        milestones=[ScheduledMilestone.model_validate(m, from_attributes=True) for m in milestones],
        can_manage=manages and p.archived_at is None,
    )


async def get(db: AsyncSession, actor: Actor, key: int) -> TaskDetail:
    row = (await db.execute(_query(actor).where(Task.id == key))).one_or_none()
    if row is None:
        raise not_found()
    t: Task = row[0]
    before, after = aliased(TaskDependency), aliased(TaskDependency)
    earlier = select(Task).join(before, before.predecessor_id == Task.id).where(before.successor_id == key)
    later = select(Task).join(after, after.successor_id == Task.id).where(after.predecessor_id == key)
    names = [
        [TaskName(id=n.id, name=n.name, status=n.status) for n in await db.scalars(q.order_by(Task.id))]
        for q in (earlier, later)
    ]
    steps = await db.execute(
        select(ActivityLog, User.full_name)
        .outerjoin(User, User.id == ActivityLog.user_id)
        .where(ActivityLog.entity_type == "task", ActivityLog.entity_id == key)
        .order_by(ActivityLog.id.desc())
        .limit(50)
    )
    parts = text("SELECT count(*) FROM component_task_links WHERE task_id = :id")
    return TaskDetail(
        **_row(actor, await today(db), *row),
        description=t.description,
        milestone_id=t.milestone_id,
        milestone_title=await db.scalar(select(Milestone.title).where(Milestone.id == t.milestone_id)),
        estimated_hours=t.estimated_hours,
        weight=t.weight,
        predecessors=names[0],
        successors=names[1],
        documents=await documents.of(db, actor, task_id=key),
        history=[
            TaskStep(
                action=log.action,
                by=by,
                before=log.changes.get("before"),
                after=log.changes.get("after"),
                created_at=log.created_at,
            )
            for log, by in steps
        ],
        building_parts=await db.scalar(parts, {"id": key}) or 0,
    )
