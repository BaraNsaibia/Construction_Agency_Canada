"""Who may read and add files of a project."""

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError, not_found
from app.modules.auth.actor import Actor
from app.modules.documents.staff import FROM_SITE
from app.modules.projects.models import Project
from app.modules.projects.policy import managed_by, visible_to


async def readable(db: AsyncSession, actor: Actor, reference: str) -> int:
    key = await db.scalar(select(Project.id).where(Project.reference == reference, visible_to(actor)))
    if key is None:
        raise not_found()
    return key


async def addable(db: AsyncSession, actor: Actor, reference: str, category: str) -> int:
    """Whoever runs the project adds anything. Everyone else on it adds what comes from the site."""
    key = await readable(db, actor, reference)
    runs = await db.scalar(select(Project.id).where(Project.id == key, managed_by(actor)))
    if runs is None and category not in FROM_SITE:
        raise AppError(403, "NOT_ALLOWED", "Your account does not have access to this.")
    return key
