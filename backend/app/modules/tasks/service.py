"""Changing tasks. Every change recalculates the project's progress in the same transaction."""

from typing import Any

from sqlalchemy import delete, select, text, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import storage
from app.core.changes import expect
from app.core.clock import today
from app.core.errors import AppError, not_found
from app.modules.audit.service import record
from app.modules.auth.actor import Actor
from app.modules.documents.models import Document
from app.modules.notifications.service import notify
from app.modules.projects.manage import recalculate
from app.modules.projects.models import CostEntry, Milestone, Project, ProjectMember, Task, TaskDependency
from app.modules.projects.policy import archived, lock_managed, managed_by, visible_to
from app.modules.tasks.schemas import NewTask, TaskEdit, TaskMove
from app.modules.users.models import Employee, User
from app.modules.users.people import employee_user

COLUMNS = ("name", "description", "milestone_id", "assignee_id", "priority", "start_date", "deadline",
           "estimated_hours", "weight", "client_visible")  # fmt: skip


def about(task: Task, project: Project) -> dict[str, str]:
    return {"reference": str(task.id), "title": task.name, "project": project.title}


def invalid(field: str, why: str, message: str) -> AppError:
    return AppError(422, "VALIDATION_FAILED", message, {field: why})


async def _check(db: AsyncSession, project: Project, task: Task) -> None:
    if task.start_date and task.deadline and task.deadline < task.start_date:
        raise invalid("deadline", "before_start", "The deadline is before the start.")
    if task.milestone_id:
        milestone = await db.get(Milestone, task.milestone_id)
        if milestone is None or milestone.project_id != project.id:
            raise invalid("milestone_id", "unknown", "This milestone does not belong to the project.")


async def _check_assignee(db: AsyncSession, project: Project, employee_id: int | None) -> None:
    if employee_id is None:
        return
    found = await db.scalar(
        select(User.is_active)
        .join(Employee, Employee.user_id == User.id)
        .join(ProjectMember, ProjectMember.employee_id == Employee.id)
        .where(Employee.id == employee_id, ProjectMember.project_id == project.id)
    )
    if not found:
        raise invalid("assignee_id", "not_on_project", "This person is not on the project's team.")


async def _tell_assignee(db: AsyncSession, actor: Actor, task: Task, project: Project) -> None:
    user = await employee_user(db, task.assignee_id)
    if user and user != actor.user_id:
        await notify(db, [user], "TASK_ASSIGNED", "task", task.id, **about(task, project))


async def _set_predecessors(db: AsyncSession, project: Project, task: Task, wanted: list[int]) -> None:
    ids = set(wanted)
    known = set(await db.scalars(select(Task.id).where(Task.project_id == project.id, Task.id.in_(ids))))
    if known != ids or task.id in ids:
        raise invalid("predecessors", "unknown", "A task can only wait for other tasks of the same project.")
    await db.execute(delete(TaskDependency).where(TaskDependency.successor_id == task.id))
    for key in ids:
        db.add(TaskDependency(predecessor_id=key, successor_id=task.id, project_id=project.id))
    try:
        await db.flush()
    except IntegrityError as e:
        await db.rollback()
        raise AppError(409, "DEPENDENCY_LOOP", "These tasks would wait for each other in a circle.") from e
    if task.status == "COMPLETED":
        await _require_finished(db, task)


async def create(db: AsyncSession, actor: Actor, data: NewTask) -> int:
    project = await lock_managed(db, actor, data.project)
    task = Task(project_id=project.id, **data.model_dump(include=set(COLUMNS)))
    task.description = data.description or ""
    await _check(db, project, task)
    await _check_assignee(db, project, task.assignee_id)
    db.add(task)
    await db.flush()
    await _set_predecessors(db, project, task, data.predecessors)
    record(db, "task.created", actor.user_id, ("task", task.id), project=project.reference, name=task.name)
    await _tell_assignee(db, actor, task, project)
    await recalculate(db, project.id, actor)
    await db.commit()
    return task.id


async def _locked(db: AsyncSession, actor: Actor, key: int, managing: bool) -> tuple[Task, Project, bool]:
    row = (
        await db.execute(
            select(Task, Project, managed_by(actor))
            .join(Project, Project.id == Task.project_id)
            .where(Task.id == key, visible_to(actor))
            .with_for_update(of=Task)
        )
    ).one_or_none()
    if row is None:
        raise not_found()
    task, project, manages = row
    if project.archived_at:
        raise archived()
    if not manages and (managing or task.assignee_id != actor.employee_id):
        raise AppError(403, "NOT_ALLOWED", "Your account does not have access to this.")
    return task, project, manages


async def edit(db: AsyncSession, actor: Actor, key: int, data: TaskEdit) -> None:
    task, project, _ = await _locked(db, actor, key, managing=True)
    expect(task, data.version)
    sent = data.model_dump(include=data.model_fields_set & set(COLUMNS))
    if "description" in sent:
        sent["description"] = sent["description"] or ""
    if "name" in sent and not sent["name"]:
        raise invalid("name", "missing", "A task needs a name.")
    changed = {name: value for name, value in sent.items() if getattr(task, name) != value}
    dates = {
        name: [str(getattr(task, name)), str(changed[name])] for name in ("start_date", "deadline") if name in changed
    }
    # Nothing is written before the task as a whole has been checked.
    with db.no_autoflush:
        for name, value in changed.items():
            setattr(task, name, value)
        await _check(db, project, task)
    if "assignee_id" in changed:
        await _check_assignee(db, project, task.assignee_id)
        await _tell_assignee(db, actor, task, project)
    before: set[int] = set()
    if "predecessors" in data.model_fields_set:
        links = select(TaskDependency.predecessor_id).where(TaskDependency.successor_id == key)
        before = set(await db.scalars(links))
        if before != set(data.predecessors):
            await _set_predecessors(db, project, task, data.predecessors)
            changed["predecessors"] = data.predecessors
            # Links are rows of their own. Naming a column moves the version on for everyone else.
            await db.execute(update(Task).where(Task.id == key).values(name=task.name))
    if changed:
        record(db, "task.edited", actor.user_id, ("task", key), fields=sorted(changed), **dates)
        await db.flush()
        await recalculate(db, project.id, actor)
        await db.commit()


async def _require_finished(db: AsyncSession, task: Task) -> None:
    waiting = await db.scalar(
        select(Task.name)
        .join(TaskDependency, TaskDependency.predecessor_id == Task.id)
        .where(TaskDependency.successor_id == task.id, Task.status != "COMPLETED")
        .limit(1)
    )
    if waiting:
        raise AppError(409, "WAITS_FOR_TASK", f"“{waiting}” has to be completed first.")


async def move(db: AsyncSession, actor: Actor, key: int, data: TaskMove) -> None:
    """A new status, a new percentage, or both. Whoever does the work reports; whoever runs the project completes."""
    task, project, manages = await _locked(db, actor, key, managing=False)
    expect(task, data.version)
    before = task.status
    if not manages and "COMPLETED" in (before, data.status):
        raise AppError(403, "MANAGER_COMPLETES", "A project manager checks the work and completes the task.")
    if data.status == "BLOCKED" and not data.blocked_reason:
        raise invalid("blocked_reason", "missing", "Say what is blocking the work.")
    percent = data.completion_pct
    if data.status == "COMPLETED":
        await _require_finished(db, task)
        percent = 100
    elif data.status == "TODO":
        percent = 0
    elif before == "COMPLETED" and data.status == "IN_PROGRESS" and percent in (None, 100):
        # Only a person knows how much of the work has to be done again.
        raise invalid("completion_pct", "missing", "Say how much of the work is done.")
    old, day = task.completion_pct, await today(db)
    task.status, task.completion_pct = data.status, old if percent is None else percent
    task.blocked_reason = data.blocked_reason if data.status == "BLOCKED" else None
    if data.status == "COMPLETED" and before != "COMPLETED":
        task.completed_on = day
    elif data.status != "COMPLETED":
        task.completed_on = None
    if before != data.status:
        record(
            db, "task.status", actor.user_id, ("task", key),
            before=before, after=data.status, percent=task.completion_pct, reason=task.blocked_reason,
        )  # fmt: skip
        if data.status in ("UNDER_REVIEW", "BLOCKED"):
            managers = await db.scalars(
                select(Employee.user_id)
                .join(ProjectMember, ProjectMember.employee_id == Employee.id)
                .where(ProjectMember.project_id == project.id, ProjectMember.role == "MANAGER")
            )
            readers = [m for m in managers if m != actor.user_id]
            await notify(db, readers, "TASK_STATUS", "task", key, status=data.status, **about(task, project))
    elif old != task.completion_pct:
        record(db, "task.progress", actor.user_id, ("task", key), percent=[old, task.completion_pct])
    await db.flush()
    await recalculate(db, project.id, actor)
    await db.commit()


async def remove(db: AsyncSession, actor: Actor, key: int, version: int) -> None:
    task, project, _ = await _locked(db, actor, key, managing=True)
    expect(task, version)
    if await db.scalar(select(CostEntry.id).where(CostEntry.task_id == key).limit(1)):
        raise AppError(409, "TASK_HAS_COSTS", "Costs are recorded on this task, so it has to be kept.")
    files = list(await db.scalars(select(Document).where(Document.task_id == key)))
    keys = [f.storage_key for f in files]
    await db.execute(delete(Document).where(Document.task_id == key))
    await db.delete(task)
    record(
        db, "task.deleted", actor.user_id, ("task", key),
        name=task.name, project=project.reference, files=[f.title for f in files],
    )  # fmt: skip
    await db.flush()
    await recalculate(db, project.id, actor)
    await db.commit()
    for name in keys:
        storage.remove(name)


async def accepts_files(db: AsyncSession, actor: Actor, key: int) -> None:
    await _locked(db, actor, key, managing=False)
    # The upload takes its time. Nobody waits for it on this row.
    await db.commit()


_DUE = text(
    """
    SELECT t.id, t.name, t.deadline, p.title, e.user_id, t.deadline < :today AS late, t.project_id
    FROM tasks t JOIN projects p ON p.id = t.project_id LEFT JOIN employees e ON e.id = t.assignee_id
    WHERE t.status <> 'COMPLETED' AND p.archived_at IS NULL AND p.status NOT IN ('CANCELLED', 'COMPLETED', 'ON_HOLD')
      AND ((t.deadline < :today AND t.late_notice_for IS DISTINCT FROM t.deadline)
        OR (t.deadline BETWEEN :today AND :today + 2 AND t.due_notice_for IS DISTINCT FROM t.deadline))
    ORDER BY t.id FOR UPDATE OF t SKIP LOCKED
    """
)


async def announce_deadlines(db: AsyncSession) -> int:
    """One notice when a deadline comes close and one when it passes. A new deadline starts again."""
    rows: list[Any] = list(await db.execute(_DUE, {"today": await today(db)}))
    for key, name, deadline, title, assignee, is_late, project in rows:
        readers = {assignee} if assignee else set()
        if is_late or not assignee:
            readers |= set(
                await db.scalars(
                    select(Employee.user_id)
                    .join(ProjectMember, ProjectMember.employee_id == Employee.id)
                    .where(ProjectMember.project_id == project, ProjectMember.role == "MANAGER")
                )
            )
        kind = "TASK_LATE" if is_late else "TASK_DUE"
        await notify(
            db, readers, kind, "task", key, reference=str(key), title=name, project=title, deadline=deadline.isoformat()
        )
        column = Task.late_notice_for if is_late else Task.due_notice_for
        await db.execute(update(Task).where(Task.id == key).values({column: deadline}))
    return len(rows)
