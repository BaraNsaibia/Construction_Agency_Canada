"""The team: what people do, what they work on and how busy they are."""

from collections.abc import Sequence
from datetime import date, timedelta
from decimal import Decimal
from typing import Any

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.clock import now, today
from app.core.db import fetch_page
from app.core.errors import not_found
from app.core.paging import Page, PageQuery, like, ordered
from app.modules.audit.service import record
from app.modules.auth.actor import Actor
from app.modules.employees.schemas import (
    Appointment,
    EmployeeDetail,
    EmployeeEdit,
    EmployeeRow,
    OnProject,
    Week,
)
from app.modules.employees.workload import Load, loads, monday, rounded
from app.modules.projects.models import Project, ProjectMember, Task
from app.modules.projects.policy import visible_to
from app.modules.reservations.models import AppointmentType, Reservation
from app.modules.tasks import reading as tasks
from app.modules.users.models import Employee, Role, User

WEEKS = 8


def _tasks(*where: Any) -> Any:
    query = select(func.count()).select_from(Task).join(Project, Project.id == Task.project_id)
    return (
        query.where(Task.assignee_id == Employee.id, Task.status != "COMPLETED", Project.archived_at.is_(None), *where)
        .correlate(Employee)
        .scalar_subquery()
    )


PROJECTS = (
    select(func.count())
    .select_from(ProjectMember)
    .join(Project, Project.id == ProjectMember.project_id)
    .where(
        ProjectMember.employee_id == Employee.id,
        Project.archived_at.is_(None),
        Project.status.not_in(("COMPLETED", "CANCELLED")),
    )
    .correlate(Employee)
    .scalar_subquery()
)
OPEN = _tasks()


def _query(day: date) -> Any:
    return (
        select(Employee, User, PROJECTS, OPEN, _tasks(Task.deadline < day))
        .join(User, User.id == Employee.user_id)
        .join(Role, Role.id == User.role_id)
    )


def _row(day: date, load: Load, e: Employee, u: User, projects: int, open_tasks: int, late: int) -> dict[str, Any]:
    plain = ("id", "job_title", "phone", "skills", "weekly_capacity_hours", "takes_appointments")
    return {name: getattr(e, name) for name in plain} | {
        "user_id": u.id,
        "name": u.full_name,
        "role": u.role.code,
        "email": u.email,
        "is_active": u.is_active,
        "is_open": u.password_hash is not None and u.email_verified_at is not None,
        "is_demonstration": u.is_demonstration,
        "projects": projects,
        "open_tasks": open_tasks,
        "late_tasks": late,
        "this_week": rounded(load.weeks.get(monday(day), Decimal(0))),
        "unplanned_tasks": load.unplanned,
    }


async def list_all(
    db: AsyncSession, paging: PageQuery, q: str, role: Sequence[str], is_active: bool | None, skill: str, sort: str
) -> Page[EmployeeRow]:
    day = await today(db)
    query = _query(day)
    if q:
        term = like(q)
        skills = func.array_to_string(Employee.skills, " ")
        query = query.where(
            or_(User.full_name.ilike(term), User.email.ilike(term), Employee.job_title.ilike(term), skills.ilike(term))
        )
    if role:
        query = query.where(Role.code.in_(role))
    if is_active is not None:
        query = query.where(User.is_active == is_active)
    if skill:
        query = query.where(Employee.skills.contains([skill]))
    columns = {
        "name": User.full_name, "job_title": Employee.job_title, "open_tasks": OPEN, "projects": PROJECTS,
        "created_at": User.created_at,
    }  # fmt: skip
    rows, total = await fetch_page(db, ordered(query, sort, columns, Employee.id), paging.page, paging.size)
    busy = await loads(db, [r[0].id for r in rows], day)
    items = [EmployeeRow(**_row(day, busy[r[0].id], *r)) for r in rows]
    return Page(items=items, page=paging.page, page_size=paging.size, total=total)


async def get(db: AsyncSession, actor: Actor, key: int) -> EmployeeDetail:
    day = await today(db)
    row = (await db.execute(_query(day).where(Employee.id == key))).one_or_none()
    if row is None:
        raise not_found()
    load = (await loads(db, [key], day))[key]
    # The numbers count everything this person does. Names appear only for projects the reader may open.
    projects = await db.execute(
        select(Project, ProjectMember.role)
        .join(ProjectMember, ProjectMember.project_id == Project.id)
        .where(ProjectMember.employee_id == key, visible_to(actor), Project.archived_at.is_(None))
        .order_by(Project.id.desc())
        .limit(100)
    )
    work = await tasks.list_all(
        db, actor, PageQuery(page=1, size=100), "", None, key, False, False,
        ["TODO", "IN_PROGRESS", "UNDER_REVIEW", "BLOCKED"], None, False, None, None, "deadline",
    )  # fmt: skip
    coming = await db.execute(
        select(Reservation, AppointmentType)
        .join(AppointmentType, AppointmentType.id == Reservation.appointment_type_id)
        .where(
            Reservation.host_employee_id == key,
            Reservation.status == "CONFIRMED",
            func.upper(Reservation.during) > now(),
            or_(actor.role == "ADMIN", actor.employee_id == key),
        )
        .order_by(func.lower(Reservation.during))
        .limit(20)
    )
    first = monday(day)
    return EmployeeDetail(
        **_row(day, load, *row),
        created_at=row[1].created_at,
        weeks=[
            Week(monday=week, hours=rounded(load.weeks.get(week, Decimal(0))))
            for week in (first + timedelta(weeks=n) for n in range(WEEKS))
        ],
        on_projects=[OnProject(reference=p.reference, title=p.title, status=p.status, role=r) for p, r in projects],
        tasks=work.items,
        appointments=[
            Appointment(
                reference=r.reference, type_en=t.name_en, type_fr=t.name_fr, start=r.during.lower, end=r.during.upper
            )
            for r, t in coming
        ],
        can_edit=actor.role == "ADMIN",
    )


async def edit(db: AsyncSession, actor: Actor, key: int, data: EmployeeEdit) -> None:
    employee = await db.scalar(select(Employee).where(Employee.id == key).with_for_update())
    if employee is None:
        raise not_found()
    user = await db.get_one(User, employee.user_id)
    values = data.model_dump(exclude={"name"})
    changed = [name for name, value in values.items() if getattr(employee, name) != value]
    changed += ["name"] if user.full_name != data.name else []
    for name, value in values.items():
        setattr(employee, name, value)
    user.full_name = data.name
    if changed:
        record(db, "employee.edited", actor.user_id, ("employee", key), fields=sorted(changed))
        await db.commit()
