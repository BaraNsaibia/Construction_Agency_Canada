"""Team, milestones, news from the site and costs of one project."""

from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.clock import now
from app.core.errors import AppError, not_found
from app.modules.audit.service import record
from app.modules.auth.actor import Actor
from app.modules.notifications.service import notify
from app.modules.projects.manage import about, client_user
from app.modules.projects.models import CostEntry, Milestone, Project, ProjectMember, ProjectUpdate, Task
from app.modules.projects.policy import lock_managed
from app.modules.projects.staff_schemas import (
    CostEntryOut,
    CostInput,
    CostTotal,
    MilestoneInput,
    ProjectCosts,
    UpdateInput,
)
from app.modules.users.models import User
from app.modules.users.people import MANAGERS, working


async def set_member(db: AsyncSession, actor: Actor, reference: str, employee_id: int, role: str) -> None:
    project = await lock_managed(db, actor, reference)
    person = await working(db, employee_id, "employee_id", *(MANAGERS if role == "MANAGER" else ()))
    member = await db.get(ProjectMember, (project.id, employee_id))
    if member and member.role == role:
        return
    if member:
        if member.role == "MANAGER":
            await _keep_a_manager(db, actor, project, employee_id)
        member.role = role
    else:
        db.add(ProjectMember(project_id=project.id, employee_id=employee_id, role=role))
        if person.id != actor.user_id:
            await notify(db, [person.id], "PROJECT_ASSIGNED", "project", project.id, **about(project))
    record(db, "project.member_set", actor.user_id, ("project", project.id), employee=employee_id, role=role)
    await db.commit()


async def _keep_a_manager(db: AsyncSession, actor: Actor, project: Project, leaving: int) -> None:
    """A manager could otherwise lock themselves out, and nobody would hear from the client."""
    others = await db.scalar(
        select(func.count()).where(
            ProjectMember.project_id == project.id,
            ProjectMember.role == "MANAGER",
            ProjectMember.employee_id != leaving,
        )
    )
    if not others and actor.role != "ADMIN":
        raise AppError(409, "LAST_MANAGER", "This is the only manager of the project.")


async def remove_member(db: AsyncSession, actor: Actor, reference: str, employee_id: int) -> None:
    project = await lock_managed(db, actor, reference)
    member = await db.get(ProjectMember, (project.id, employee_id))
    if member is None:
        raise not_found()
    if member.role == "MANAGER":
        await _keep_a_manager(db, actor, project, employee_id)
    unfinished = await db.scalar(
        select(func.count()).where(
            Task.project_id == project.id, Task.assignee_id == employee_id, Task.status != "COMPLETED"
        )
    )
    if unfinished:
        raise AppError(409, "MEMBER_HAS_TASKS", f"Give their {unfinished} unfinished tasks to someone else first.")
    await db.delete(member)
    record(db, "project.member_removed", actor.user_id, ("project", project.id), employee=employee_id)
    await db.commit()


async def _part(db: AsyncSession, project: Project, model: type, key: int):  # type: ignore[no-untyped-def]
    row = await db.scalar(select(model).where(model.id == key, model.project_id == project.id))
    if row is None:
        raise not_found()
    return row


async def add_milestone(db: AsyncSession, actor: Actor, reference: str, data: MilestoneInput) -> int:
    project = await lock_managed(db, actor, reference)
    row = Milestone(project_id=project.id, **data.model_dump())
    db.add(row)
    await db.flush()
    record(db, "milestone.created", actor.user_id, ("project", project.id), title=data.title)
    await db.commit()
    return row.id


async def edit_milestone(db: AsyncSession, actor: Actor, reference: str, key: int, data: MilestoneInput) -> None:
    project = await lock_managed(db, actor, reference)
    row = await _part(db, project, Milestone, key)
    for name, value in data.model_dump().items():
        setattr(row, name, value)
    record(db, "milestone.edited", actor.user_id, ("project", project.id), title=data.title, due=str(data.due_on))
    await db.commit()


async def remove_milestone(db: AsyncSession, actor: Actor, reference: str, key: int) -> None:
    project = await lock_managed(db, actor, reference)
    row = await _part(db, project, Milestone, key)
    await db.delete(row)
    record(db, "milestone.deleted", actor.user_id, ("project", project.id), title=row.title)
    await db.commit()


async def _tell_client(db: AsyncSession, project: Project) -> None:
    reader = await client_user(db, project.client_id)
    if reader is None:
        raise AppError(409, "NO_CLIENT_ACCOUNT", "This project has no client who could read this.")
    await notify(db, [reader], "PROJECT_UPDATE", "project", project.id, **about(project))


async def add_update(db: AsyncSession, actor: Actor, reference: str, data: UpdateInput) -> int:
    """News stays with the team until it is released."""
    project = await lock_managed(db, actor, reference)
    row = ProjectUpdate(
        project_id=project.id,
        author_id=actor.user_id,
        title=data.title,
        body=data.body,
        released_to_client_at=now() if data.release else None,
    )
    db.add(row)
    await db.flush()
    if data.release:
        await _tell_client(db, project)
    record(db, "update.created", actor.user_id, ("project", project.id), title=data.title, released=data.release)
    await db.commit()
    return row.id


async def edit_update(db: AsyncSession, actor: Actor, reference: str, key: int, data: UpdateInput) -> None:
    project = await lock_managed(db, actor, reference)
    row = await _part(db, project, ProjectUpdate, key)
    if row.released_to_client_at:
        raise AppError(409, "ALREADY_SHARED", "The client has already received this. Write a new one instead.")
    row.title, row.body = data.title, data.body
    if data.release:
        row.released_to_client_at = now()
        await _tell_client(db, project)
    record(db, "update.edited", actor.user_id, ("project", project.id), title=data.title, released=data.release)
    await db.commit()


async def remove_update(db: AsyncSession, actor: Actor, reference: str, key: int) -> None:
    project = await lock_managed(db, actor, reference)
    row = await _part(db, project, ProjectUpdate, key)
    if row.released_to_client_at:
        raise AppError(409, "ALREADY_SHARED", "The client has already received this. Write a new one instead.")
    await db.delete(row)
    record(db, "update.deleted", actor.user_id, ("project", project.id), title=row.title)
    await db.commit()


async def costs(db: AsyncSession, project: Project) -> ProjectCosts:
    """The caller has checked that the person may see money."""
    totals = await db.execute(
        select(CostEntry.category, func.sum(CostEntry.amount))
        .where(CostEntry.project_id == project.id)
        .group_by(CostEntry.category)
        .order_by(func.sum(CostEntry.amount).desc())
    )
    by_category = [CostTotal(category=c, amount=a) for c, a in totals]
    rows = await db.execute(
        select(CostEntry, Task.name, User.full_name)
        .join(User, User.id == CostEntry.recorded_by)
        .outerjoin(Task, Task.id == CostEntry.task_id)
        .where(CostEntry.project_id == project.id)
        .order_by(CostEntry.incurred_on.desc(), CostEntry.id.desc())
        .limit(500)
    )
    plain = ("id", "category", "description", "amount", "incurred_on", "created_at")
    return ProjectCosts(
        budget=project.budget,
        spent=sum((t.amount for t in by_category), start=Decimal(0)),
        by_category=by_category,
        entries=[
            CostEntryOut(**{name: getattr(e, name) for name in plain}, task_name=task, recorded_by=by)
            for e, task, by in rows
        ],
    )


async def add_cost(db: AsyncSession, actor: Actor, reference: str, data: CostInput) -> int:
    project = await lock_managed(db, actor, reference)
    if data.amount == 0:
        raise AppError(422, "VALIDATION_FAILED", "The amount cannot be zero.", {"amount": "missing"})
    if data.task_id:
        await _part(db, project, Task, data.task_id)
    row = CostEntry(project_id=project.id, recorded_by=actor.user_id, **data.model_dump())
    db.add(row)
    await db.flush()
    record(db, "cost.recorded", actor.user_id, ("project", project.id), cost=row.id, amount=str(data.amount))
    await db.commit()
    return row.id


async def remove_cost(db: AsyncSession, actor: Actor, reference: str, key: int) -> None:
    project = await lock_managed(db, actor, reference)
    row = await _part(db, project, CostEntry, key)
    await db.delete(row)
    record(
        db, "cost.deleted", actor.user_id, ("project", project.id),
        cost=key, amount=str(row.amount), description=row.description,
    )  # fmt: skip
    await db.commit()
