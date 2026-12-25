"""Projects as the team reads them."""

from typing import Any

from sqlalchemy import ColumnElement, func, or_, select, text
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.core.clock import today
from app.core.db import fetch_page
from app.core.errors import not_found
from app.core.paging import Page, PageQuery, like, ordered
from app.modules.auth.actor import Actor
from app.modules.projects import parts
from app.modules.projects.models import Milestone, ProgressRecord, Project, ProjectMember, ProjectUpdate, Task
from app.modules.projects.policy import may_manage, may_see_costs, visible_to
from app.modules.projects.schemas import ClientProject
from app.modules.projects.service import levels
from app.modules.projects.staff_schemas import (
    Member,
    MilestoneOut,
    ProgressStep,
    ProjectClient,
    ProjectCosts,
    ProjectDetail,
    ProjectRow,
    TaskCount,
    UpdateOut,
)
from app.modules.ratings.schemas import ProjectRating
from app.modules.ratings.service import of_project
from app.modules.requests.models import Service, ServiceRequest
from app.modules.users.models import Client, Employee, User

ClientUser = aliased(User, name="client_user")
OPEN_TASKS = (
    select(func.count())
    .where(Task.project_id == Project.id, Task.status != "COMPLETED")
    .correlate(Project)
    .scalar_subquery()
)
MANAGER = (
    select(User.full_name)
    .join(Employee, Employee.user_id == User.id)
    .join(ProjectMember, ProjectMember.employee_id == Employee.id)
    .where(ProjectMember.project_id == Project.id, ProjectMember.role == "MANAGER")
    .order_by(ProjectMember.created_at)
    .limit(1)
    .correlate(Project)
    .scalar_subquery()
)


def _overdue(day: Any) -> Any:
    late = select(func.count()).where(Task.project_id == Project.id, Task.status != "COMPLETED", Task.deadline < day)
    return late.correlate(Project).scalar_subquery()


def _query(actor: Actor, day: Any) -> Any:
    return (
        select(Project, ClientUser.full_name, ProjectMember.role, MANAGER, OPEN_TASKS, _overdue(day))
        .outerjoin(Client, Client.id == Project.client_id)
        .outerjoin(ClientUser, ClientUser.id == Client.user_id)
        .outerjoin(
            ProjectMember, (ProjectMember.project_id == Project.id) & (ProjectMember.employee_id == actor.employee_id)
        )
        .where(visible_to(actor))
    )


def _row(
    actor: Actor, p: Project, client: str | None, membership: Any, manager: str | None, tasks: int, late: int
) -> dict[str, Any]:
    return {name: getattr(p, name) for name in ClientProject.model_fields} | {
        "category": p.category,
        "client_name": client,
        "membership": membership,
        "manager_name": manager,
        "open_tasks": tasks,
        "overdue_tasks": late,
        "is_archived": p.archived_at is not None,
        "is_public": p.is_public,
        "budget": p.budget if may_see_costs(actor, membership) else None,
    }


async def list_all(
    db: AsyncSession, actor: Actor, paging: PageQuery, q: str, status: list[str], category: str | None,
    archived: bool, late: bool, sort: str,
) -> Page[ProjectRow]:  # fmt: skip
    day = await today(db)
    where: list[ColumnElement[bool]] = [Project.archived_at.is_not(None) if archived else Project.archived_at.is_(None)]
    if q:
        term = like(q)
        where.append(
            or_(
                Project.title.ilike(term),
                Project.reference.ilike(term),
                Project.location.ilike(term),
                ClientUser.full_name.ilike(term),
            )
        )
    if status:
        where.append(Project.status.in_(status))
    if category:
        where.append(Project.category == category)
    if late:
        where.append(_overdue(day) > 0)
    columns = {
        "created_at": Project.created_at, "title": Project.title, "deadline": Project.deadline,
        "progress": Project.progress_pct, "client": ClientUser.full_name, "status": Project.status,
    }  # fmt: skip
    query = ordered(_query(actor, day).where(*where), sort, columns, Project.id)
    rows, total = await fetch_page(db, query, paging.page, paging.size)
    return Page(
        items=[ProjectRow(**_row(actor, *r)) for r in rows], page=paging.page, page_size=paging.size, total=total
    )


async def _find(db: AsyncSession, actor: Actor, reference: str) -> Any:
    row = (await db.execute(_query(actor, await today(db)).where(Project.reference == reference))).one_or_none()
    if row is None:
        raise not_found()
    return row


async def get(db: AsyncSession, actor: Actor, reference: str) -> ProjectDetail:
    row = await _find(db, actor, reference)
    p, membership = row[0], row[2]
    manage = may_manage(actor, membership)
    client = None
    # An employee works on the building and has no need for the client's address or phone.
    if p.client_id and manage:
        person = select(Client, User).join(User, User.id == Client.user_id).where(Client.id == p.client_id)
        c, u = (await db.execute(person)).one()
        client = ProjectClient(id=c.id, name=u.full_name, company_name=c.company_name, email=u.email, phone=c.phone)
    load = (
        select(func.count())
        .where(Task.project_id == p.id, Task.assignee_id == Employee.id, Task.status != "COMPLETED")
        .correlate(Employee)
        .scalar_subquery()
    )
    team = await db.execute(
        select(Employee.id, User.full_name, Employee.job_title, ProjectMember.role, load, User.is_active)
        .join(User, User.id == Employee.user_id)
        .join(ProjectMember, ProjectMember.employee_id == Employee.id)
        .where(ProjectMember.project_id == p.id)
        .order_by(ProjectMember.role, User.full_name)
    )
    milestones = await db.scalars(
        select(Milestone).where(Milestone.project_id == p.id).order_by(Milestone.due_on, Milestone.id)
    )
    news = await db.execute(
        select(ProjectUpdate, User.full_name)
        .join(User, User.id == ProjectUpdate.author_id)
        .where(ProjectUpdate.project_id == p.id)
        .order_by(ProjectUpdate.id.desc())
        .limit(100)
    )
    history = await db.execute(
        select(ProgressRecord, User.full_name)
        .outerjoin(User, User.id == ProgressRecord.changed_by)
        .where(ProgressRecord.project_id == p.id)
        .order_by(ProgressRecord.id.desc())
        .limit(60)
    )
    counts = await db.execute(select(Task.status, func.count()).where(Task.project_id == p.id).group_by(Task.status))
    source = await db.scalar(select(ServiceRequest.reference).where(ServiceRequest.id == p.source_request_id))
    rating = await of_project(db, p.id) if manage else None
    model = text("SELECT EXISTS (SELECT 1 FROM building_models WHERE project_id = :id AND is_current)")
    return ProjectDetail(
        **_row(actor, *row),
        description=p.description,
        completed_on=p.completed_on,
        service=await db.scalar(select(Service.code).where(Service.id == p.service_id)) if p.service_id else None,
        client=client,
        request_reference=source if manage else None,
        members=[
            Member(employee_id=i, name=n, job_title=j, role=r, open_tasks=o, is_active=a) for i, n, j, r, o, a in team
        ],
        milestones=[MilestoneOut.model_validate(m, from_attributes=True) for m in milestones],
        updates=[
            UpdateOut(author=by, **{name: getattr(u, name) for name in UpdateOut.model_fields if name != "author"})
            for u, by in news
        ],
        levels=await levels(db, p.id, released_only=False),
        task_counts=[TaskCount(status=s, count=n) for s, n in counts],
        progress_override_pct=p.progress_override_pct,
        progress_override_reason=p.progress_override_reason,
        progress_history=[
            ProgressStep(
                changed_by=by, progress_pct=h.progress_pct, is_override=h.is_override, reason=h.reason,
                created_at=h.created_at,
            )
            for h, by in history
        ],
        has_model=bool(await db.scalar(model, {"id": p.id})),
        rating=rating and ProjectRating.model_validate(rating, from_attributes=True),
        version=p.version,
        can_manage=manage,
        can_delete=actor.role == "ADMIN" and p.archived_at is not None,
    )  # fmt: skip


async def costs(db: AsyncSession, actor: Actor, reference: str) -> ProjectCosts:
    row = await _find(db, actor, reference)
    if not may_see_costs(actor, row[2]):
        raise not_found()
    return await parts.costs(db, row[0])
