"""What the company offers and says about itself: services, prices, contact details and published projects."""

from pathlib import Path
from typing import Any

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.changes import expect
from app.core.clock import now
from app.core.config import get_settings
from app.core.db import fetch_page
from app.core.errors import AppError, not_found
from app.core.paging import Page, PageQuery, like, ordered
from app.modules.audit.service import record
from app.modules.auth.actor import Actor
from app.modules.catalog.models import CompanySettings
from app.modules.catalog.schemas import (
    Company,
    CompanyFacts,
    CompanyInput,
    CostItemInput,
    CostItemRow,
    Enquiry,
    NewCostItem,
    NewService,
    OpenHours,
    PublicProject,
    PublicService,
    Publishing,
    PublishingInput,
    ServiceInput,
    ServiceRow,
    Site,
)
from app.modules.documents.models import Document
from app.modules.documents.service import stored
from app.modules.projects.models import Project
from app.modules.projects.policy import SHOWN, archived, on_website
from app.modules.public.models import ContactSubmission
from app.modules.quotations.models import CostItem
from app.modules.ratings.models import Rating
from app.modules.ratings.service import public_out
from app.modules.requests.models import Service
from app.modules.reservations.models import AvailabilityRule
from app.modules.users.models import User

IMAGES = ("image/jpeg", "image/png", "image/webp")


def _taken(field: str) -> AppError:
    return AppError(409, "CODE_IN_USE", "This is already used.", {field: "in_use"})


async def list_services(db: AsyncSession) -> list[ServiceRow]:
    rows = await db.scalars(select(Service).order_by(Service.position, Service.id))
    return [ServiceRow.model_validate(s, from_attributes=True) for s in rows]


async def add_service(db: AsyncSession, actor: Actor, data: NewService) -> None:
    if await db.scalar(select(Service.id).where(Service.code == data.code)):
        raise _taken("code")
    row = Service(**data.model_dump())
    db.add(row)
    await db.flush()
    record(db, "service.created", actor.user_id, ("service", row.id), code=data.code)
    await db.commit()


async def edit_service(db: AsyncSession, actor: Actor, code: str, data: ServiceInput) -> None:
    row = await db.scalar(select(Service).where(Service.code == code).with_for_update())
    if row is None:
        raise not_found()
    for name, value in data.model_dump().items():
        setattr(row, name, value)
    record(db, "service.edited", actor.user_id, ("service", row.id), code=code, active=data.is_active)
    await db.commit()


async def company(db: AsyncSession) -> Company | None:
    """Nothing in a new installation, until an administrator enters it."""
    row = await db.scalar(select(CompanySettings))
    return row and Company.model_validate(row, from_attributes=True)


async def edit_company(db: AsyncSession, actor: Actor, data: CompanyInput) -> None:
    row = await db.scalar(select(CompanySettings).with_for_update())
    values = data.model_dump(mode="json") | {"latitude": data.latitude, "longitude": data.longitude}
    if row is None:
        db.add(CompanySettings(**values))
        record(db, "company.entered", actor.user_id)
        await db.commit()
        return
    changed = [name for name, value in values.items() if getattr(row, name) != value]
    for name, value in values.items():
        setattr(row, name, value)
    if changed:
        # Once somebody enters real details, they are no longer a sample.
        row.is_demonstration = False
        record(db, "company.edited", actor.user_id, fields=sorted(changed))
        await db.commit()


async def list_cost_items(
    db: AsyncSession, paging: PageQuery, q: str, category: str | None, is_active: bool | None, sort: str
) -> Page[CostItemRow]:
    query = select(CostItem)
    if q:
        query = query.where(or_(CostItem.code.ilike(like(q)), CostItem.name.ilike(like(q))))
    if category:
        query = query.where(CostItem.category == category)
    if is_active is not None:
        query = query.where(CostItem.is_active == is_active)
    columns = {
        "code": CostItem.code, "name": CostItem.name, "unit_price": CostItem.unit_price,
        "priced_on": CostItem.priced_on, "category": CostItem.category,
    }  # fmt: skip
    rows, total = await fetch_page(db, ordered(query, sort, columns, CostItem.id), paging.page, paging.size)
    items = [CostItemRow.model_validate(r[0], from_attributes=True) for r in rows]
    return Page(items=items, page=paging.page, page_size=paging.size, total=total)


async def add_cost_item(db: AsyncSession, actor: Actor, data: NewCostItem) -> None:
    if await db.scalar(select(CostItem.id).where(CostItem.code == data.code)):
        raise _taken("code")
    row = CostItem(**data.model_dump())
    db.add(row)
    await db.flush()
    record(db, "cost_item.created", actor.user_id, ("cost_item", row.id), code=data.code, price=str(data.unit_price))
    await db.commit()


async def edit_cost_item(db: AsyncSession, actor: Actor, code: str, data: CostItemInput) -> None:
    row = await db.scalar(select(CostItem).where(CostItem.code == code).with_for_update())
    if row is None:
        raise not_found()
    before = str(row.unit_price)
    for name, value in data.model_dump().items():
        setattr(row, name, value)
    row.is_demonstration = False
    record(
        db, "cost_item.edited", actor.user_id, ("cost_item", row.id),
        code=code, before=before, after=str(data.unit_price),
    )  # fmt: skip
    await db.commit()


async def list_enquiries(db: AsyncSession, paging: PageQuery, q: str, handled: bool | None) -> Page[Enquiry]:
    query = select(ContactSubmission, User.full_name).outerjoin(User, User.id == ContactSubmission.handled_by)
    if q:
        term = like(q)
        query = query.where(
            or_(
                ContactSubmission.name.ilike(term),
                ContactSubmission.email.ilike(term),
                ContactSubmission.message.ilike(term),
            )
        )
    if handled is not None:
        query = query.where(ContactSubmission.handled_at.is_not(None) == handled)
    rows, total = await fetch_page(db, query.order_by(ContactSubmission.id.desc()), paging.page, paging.size)
    plain = ("id", "name", "email", "phone", "message", "created_at", "handled_at")
    items = [Enquiry(**{name: getattr(e, name) for name in plain}, handled_by=by) for e, by in rows]
    return Page(items=items, page=paging.page, page_size=paging.size, total=total)


async def set_handled(db: AsyncSession, actor: Actor, key: int, handled: bool) -> None:
    row = await db.scalar(select(ContactSubmission).where(ContactSubmission.id == key).with_for_update())
    if row is None:
        raise not_found()
    row.handled_at, row.handled_by = (now(), actor.user_id) if handled else (None, None)
    record(db, "contact.handled" if handled else "contact.reopened", actor.user_id, ("contact", key))
    await db.commit()


def _published() -> Any:
    return select(Project).where(on_website())


async def site(db: AsyncSession) -> Site:
    """Everything the website shows from the database, for anyone."""
    services = await db.scalars(select(Service).where(Service.is_active).order_by(Service.position, Service.id))
    newest = func.coalesce(Project.completed_on, Project.start_date).desc().nulls_last()
    projects = await db.execute(
        _published()
        .add_columns(Rating)
        .outerjoin(Rating, (Rating.project_id == Project.id) & Rating.published_at.is_not(None))
        .order_by(Project.status.desc(), newest, Project.id)
    )
    hours = await db.scalars(
        select(AvailabilityRule)
        .where(AvailabilityRule.employee_id.is_(None))
        .order_by(AvailabilityRule.weekday, AvailabilityRule.starts)
    )
    details = await db.scalar(select(CompanySettings))
    return Site(
        sends_email=get_settings().sends_email,
        hours=[OpenHours.model_validate(h, from_attributes=True) for h in hours],
        company=details and CompanyFacts.model_validate(details, from_attributes=True),
        services=[PublicService.model_validate(s, from_attributes=True) for s in services],
        projects=[
            PublicProject(
                **{
                    name: getattr(p, name)
                    for name in (
                        "slug", "title", "category", "location", "summary_en", "summary_fr", "status", "start_date",
                        "is_demonstration",
                    )
                },
                end_date=p.completed_on or p.deadline,
                has_image=p.cover_document_id is not None,
                rating=rating and public_out(rating),
            )
            for p, rating in projects
        ],
    )  # fmt: skip


async def cover(db: AsyncSession, slug: str) -> tuple[Path, Document]:
    chosen = _published().with_only_columns(Project.cover_document_id).where(Project.slug == slug)
    document = await db.scalar(select(Document).where(Document.id == chosen.scalar_subquery()))
    if document is None:
        raise not_found()
    return stored(document), document


async def _project(db: AsyncSession, reference: str, lock: bool = False) -> Project:
    query = select(Project).where(Project.reference == reference)
    row = await db.scalar(query.with_for_update() if lock else query)
    if row is None:
        raise not_found()
    return row


async def publishing(db: AsyncSession, reference: str) -> Publishing:
    return Publishing.model_validate(await _project(db, reference), from_attributes=True)


async def publish(db: AsyncSession, actor: Actor, reference: str, data: PublishingInput) -> None:
    row = await _project(db, reference, lock=True)
    expect(row, data.version)
    if row.archived_at:
        raise archived()
    if data.is_public:
        missing = {name: "missing" for name in ("slug", "summary_en", "summary_fr") if not getattr(data, name)}
        if missing:
            raise AppError(422, "VALIDATION_FAILED", "A published project needs an address and both texts.", missing)
        if row.status not in SHOWN:
            raise AppError(409, "NOT_BUILDING_YET", "Only projects in progress or completed can be published.")
    if data.slug and await db.scalar(select(Project.id).where(Project.slug == data.slug, Project.id != row.id)):
        raise _taken("slug")
    if data.cover_document_id:
        picture = await db.scalar(
            select(Document.mime_type).where(Document.id == data.cover_document_id, Document.project_id == row.id)
        )
        if picture not in IMAGES:
            raise AppError(
                422, "VALIDATION_FAILED", "Choose a photograph of this project.", {"cover_document_id": "unknown"}
            )
    before = row.is_public
    for name, value in data.model_dump(exclude={"version"}).items():
        setattr(row, name, value)
    action = "project.website_edited"
    if before != data.is_public:
        action = "project.published" if data.is_public else "project.unpublished"
    record(db, action, actor.user_id, ("project", row.id), reference=reference, slug=data.slug)
    await db.commit()
