"""The records a client and the team can talk about, who may join in, and who hears about it."""

from dataclasses import dataclass
from typing import Any, Literal

from sqlalchemy import ColumnElement, false, or_, select, true
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import not_found
from app.modules.auth.actor import Actor
from app.modules.complaints.models import Complaint
from app.modules.notifications.service import administrators
from app.modules.projects.models import Project, ProjectMember
from app.modules.projects.policy import managed_by, visible_to
from app.modules.requests.models import ServiceRequest
from app.modules.users.models import Client, Employee, User

Kind = Literal["project", "request", "complaint"]


@dataclass(frozen=True)
class Subject:
    kind: Kind
    id: int
    reference: str
    title: str
    status: str
    client_user_id: int | None


def _managed(actor: Actor) -> Any:
    return select(ProjectMember.project_id).where(
        ProjectMember.employee_id == actor.employee_id, ProjectMember.role == "MANAGER"
    )


def _projects(actor: Actor) -> ColumnElement[bool]:
    return visible_to(actor) if actor.role == "CLIENT" else managed_by(actor)


def requests_open_to(actor: Actor) -> ColumnElement[bool]:
    if actor.role == "ADMIN":
        return true()
    if actor.role == "CLIENT":
        return ServiceRequest.client_id == actor.client_id
    return ServiceRequest.manager_id == actor.employee_id if actor.role == "PROJECT_MANAGER" else false()


def complaints_open_to(actor: Actor) -> ColumnElement[bool]:
    if actor.role == "ADMIN":
        return true()
    if actor.role == "CLIENT":
        return Complaint.client_id == actor.client_id
    assigned = Complaint.assignee_id == actor.employee_id
    return or_(assigned, Complaint.project_id.in_(_managed(actor))) if actor.role == "PROJECT_MANAGER" else assigned


_SOURCES: dict[Kind, tuple[Any, Any, Any]] = {
    "project": (Project, Project.title, _projects),
    "request": (ServiceRequest, ServiceRequest.location, requests_open_to),
    "complaint": (Complaint, Complaint.subject, complaints_open_to),
}


async def find(db: AsyncSession, actor: Actor, kind: Kind, reference: str) -> Subject:
    model, title, scope = _SOURCES[kind]
    row = (
        await db.execute(
            select(model.id, model.reference, title, model.status, Client.user_id)
            .outerjoin(Client, Client.id == model.client_id)
            .where(model.reference == reference, scope(actor))
        )
    ).one_or_none()
    if row is None:
        raise not_found()
    return Subject(kind, *row)


async def staff_for(db: AsyncSession, kind: Kind, key: int) -> list[int]:
    """The people responsible for a record. Without any, every administrator."""
    project = key if kind == "project" else None
    people: set[int | None] = set()
    if kind == "request":
        people.add(await db.scalar(select(ServiceRequest.manager_id).where(ServiceRequest.id == key)))
    if kind == "complaint":
        assignee, project = (
            await db.execute(select(Complaint.assignee_id, Complaint.project_id).where(Complaint.id == key))
        ).one()
        people.add(assignee)
    if project:
        managers = select(ProjectMember.employee_id).where(
            ProjectMember.project_id == project, ProjectMember.role == "MANAGER"
        )
        people.update(await db.scalars(managers))
    active = (
        select(User.id)
        .join(Employee, Employee.user_id == User.id)
        .where(Employee.id.in_(p for p in people if p), User.is_active)
    )
    return list(await db.scalars(active)) or await administrators(db)
