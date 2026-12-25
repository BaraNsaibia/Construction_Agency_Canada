"""What the website shows from the database, for anyone."""

from fastapi import APIRouter
from sqlalchemy import func, select

from app.core.config import get_settings
from app.core.db import Db
from app.modules.website.models import CompanySettings, OpeningHours, Project, Rating, Service
from app.modules.website.schemas import CompanyFacts, OpenHours, PublicProject, PublicRating, PublicService, Site

router = APIRouter(prefix="/public", tags=["Website"])

PLAIN = (
    "slug", "title", "category", "location", "summary_en", "summary_fr", "status", "start_date", "is_demonstration",
)  # fmt: skip
RATED = ("stars", "comment", "language", "rated_at", "is_demonstration")


def _project(p: Project, r: Rating | None) -> PublicProject:
    return PublicProject(
        **{name: getattr(p, name) for name in PLAIN},
        end_date=p.completed_on or p.deadline,
        rating=r and PublicRating(**{name: getattr(r, name) for name in RATED}, name=r.public_name or ""),
    )


@router.get("/site")
async def site(db: Db) -> Site:
    """The company, its services, its opening hours and its published projects."""
    company = await db.scalar(select(CompanySettings))
    hours = await db.scalars(
        select(OpeningHours)
        .where(OpeningHours.employee_id.is_(None))
        .order_by(OpeningHours.weekday, OpeningHours.starts)
    )
    services = await db.scalars(select(Service).where(Service.is_active).order_by(Service.position, Service.id))
    newest = func.coalesce(Project.completed_on, Project.start_date).desc().nulls_last()
    projects = await db.execute(
        select(Project, Rating)
        .outerjoin(Rating, (Rating.project_id == Project.id) & Rating.published_at.is_not(None))
        # A published project is being built or finished. Plans and stopped work stay inside.
        .where(Project.is_public, Project.archived_at.is_(None), Project.status.in_(("IN_PROGRESS", "COMPLETED")))
        .order_by(Project.status.desc(), newest, Project.id)
    )
    return Site(
        company=company and CompanyFacts.model_validate(company, from_attributes=True),
        hours=[OpenHours.model_validate(h, from_attributes=True) for h in hours],
        services=[PublicService.model_validate(s, from_attributes=True) for s in services],
        projects=[_project(p, r) for p, r in projects],
        sends_email=get_settings().sends_email,
    )
