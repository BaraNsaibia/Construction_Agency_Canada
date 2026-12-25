from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import not_found
from app.modules.auth.actor import Actor
from app.modules.documents import service as documents
from app.modules.projects.models import Milestone, Project, ProjectMember, ProjectUpdate, Task
from app.modules.projects.policy import visible_to
from app.modules.projects.schemas import (
    ClientLevel,
    ClientMilestone,
    ClientProject,
    ClientProjectDetail,
    ClientProjectRow,
    ClientTask,
    ClientUpdate,
)
from app.modules.ratings.models import Rating
from app.modules.ratings.service import RATEABLE, client_out, of_project
from app.modules.users.models import Employee, User

# Only parts that have work planned.
_LEVELS = text("""
    SELECT c.level, round(avg(s.completion_pct), 1)
    FROM building_models m
    JOIN building_components c ON c.model_id = m.id
    JOIN component_status s ON s.component_id = c.id
    WHERE m.project_id = :project AND m.is_current AND s.task_count > 0
      AND (m.released_to_client_at IS NOT NULL OR NOT :released_only)
    GROUP BY c.level ORDER BY c.level
""")


async def levels(db: AsyncSession, project_id: int, released_only: bool) -> list[ClientLevel]:
    """How far each level is. Clients only see a model that was released to them."""
    rows = await db.execute(_LEVELS, {"project": project_id, "released_only": released_only})
    return [ClientLevel(level=level, completion_pct=pct) for level, pct in rows]


def _common(p: Project) -> dict[str, object]:
    return {name: getattr(p, name) for name in ClientProject.model_fields}


async def list_for_client(db: AsyncSession, actor: Actor) -> list[ClientProjectRow]:
    rows = await db.execute(
        select(Project, Rating.stars)
        .outerjoin(Rating, Rating.project_id == Project.id)
        .where(visible_to(actor))
        .order_by(Project.created_at.desc(), Project.id.desc())
    )
    return [ClientProjectRow(**_common(p), can_rate=p.status in RATEABLE, stars=stars) for p, stars in rows]


async def get_for_client(db: AsyncSession, actor: Actor, reference: str) -> ClientProjectDetail:
    project = await db.scalar(select(Project).where(Project.reference == reference, visible_to(actor)))
    if project is None:
        raise not_found()
    milestones = await db.scalars(
        select(Milestone)
        .where(Milestone.project_id == project.id, Milestone.client_visible)
        .order_by(Milestone.due_on, Milestone.id)
    )
    tasks = await db.scalars(
        select(Task)
        .where(Task.project_id == project.id, Task.client_visible)
        .order_by(Task.start_date.nulls_last(), Task.id)
    )
    manager = await db.scalar(
        select(User.full_name)
        .join(Employee, Employee.user_id == User.id)
        .join(ProjectMember, ProjectMember.employee_id == Employee.id)
        .where(ProjectMember.project_id == project.id, ProjectMember.role == "MANAGER")
        .order_by(ProjectMember.created_at)
        .limit(1)
    )
    updates = await db.scalars(
        select(ProjectUpdate)
        .where(ProjectUpdate.project_id == project.id, ProjectUpdate.released_to_client_at.is_not(None))
        .order_by(ProjectUpdate.released_to_client_at.desc())
        .limit(50)
    )
    rating = await of_project(db, project.id)
    return ClientProjectDetail(
        **_common(project),
        description=project.description,
        manager_name=manager,
        levels=await levels(db, project.id, released_only=True),
        updates=[ClientUpdate(title=u.title, body=u.body, released_at=u.released_to_client_at) for u in updates],
        documents=await documents.released(db, project_id=project.id),
        milestones=[ClientMilestone(title=m.title, due_on=m.due_on, reached_on=m.reached_on) for m in milestones],
        tasks=[ClientTask(**{name: getattr(t, name) for name in ClientTask.model_fields}) for t in tasks],
        can_rate=project.status in RATEABLE,
        rating=rating and client_out(rating),
    )
