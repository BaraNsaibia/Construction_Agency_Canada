"""Which projects a person may see, and which they may run. Every project query starts from here."""

from sqlalchemy import ColumnElement, and_, false, select, true
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError, not_found
from app.modules.auth.actor import Actor
from app.modules.projects.models import Project, ProjectMember

# A published project is being built or finished. Plans and stopped work stay inside.
SHOWN = ("IN_PROGRESS", "COMPLETED")


def on_website() -> ColumnElement[bool]:
    return and_(Project.is_public, Project.archived_at.is_(None), Project.status.in_(SHOWN))


def visible_to(actor: Actor) -> ColumnElement[bool]:
    if actor.role == "ADMIN":
        return true()
    if actor.role == "CLIENT" and actor.client_id:
        return and_(Project.client_id == actor.client_id, Project.archived_at.is_(None))
    if actor.role in ("PROJECT_MANAGER", "EMPLOYEE") and actor.employee_id:
        return and_(
            Project.id.in_(select(ProjectMember.project_id).where(ProjectMember.employee_id == actor.employee_id)),
            Project.archived_at.is_(None),
        )
    return false()


def managed_by(actor: Actor) -> ColumnElement[bool]:
    """Projects this person runs: plan, team, news and files. Administrators run all of them."""
    if actor.role == "ADMIN":
        return true()
    if actor.role != "PROJECT_MANAGER" or not actor.employee_id:
        return false()
    managed = select(ProjectMember.project_id).where(
        ProjectMember.employee_id == actor.employee_id, ProjectMember.role == "MANAGER"
    )
    return and_(Project.id.in_(managed), Project.archived_at.is_(None))


def may_manage(actor: Actor, membership: str | None) -> bool:
    return actor.role == "ADMIN" or (actor.role == "PROJECT_MANAGER" and membership == "MANAGER")


# Whoever runs a project sees its budget and costs.
may_see_costs = may_manage


async def lock_managed(db: AsyncSession, actor: Actor, reference: str) -> Project:
    row = await db.scalar(select(Project).where(Project.reference == reference, managed_by(actor)).with_for_update())
    if row is None:
        raise not_found()
    if row.archived_at:
        raise archived()
    return row


def archived() -> AppError:
    return AppError(409, "PROJECT_ARCHIVED", "This project is archived. Restore it before changing it.")
