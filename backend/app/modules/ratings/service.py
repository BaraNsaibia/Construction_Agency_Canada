"""Ratings by clients of their own projects. One reaches the website with consent, once an administrator read it."""

from datetime import timedelta
from typing import Any

from sqlalchemy import ColumnElement, func, or_, select, true
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.changes import expect
from app.core.clock import now
from app.core.db import fetch_page
from app.core.errors import AppError, not_found
from app.core.paging import Page, PageQuery, like, ordered
from app.core.rate_limit import limit
from app.modules.audit.service import record
from app.modules.auth.actor import Actor
from app.modules.conversations.subjects import staff_for
from app.modules.notifications.service import administrators, notify
from app.modules.projects.models import Project
from app.modules.projects.policy import managed_by, on_website, visible_to
from app.modules.ratings.models import Rating
from app.modules.ratings.schemas import (
    ClientRating,
    ProjectRating,
    PublicRating,
    RatingInput,
    RatingSummary,
    StaffRating,
)
from app.modules.users.models import Client, User

# Before work begins there is nothing to rate.
RATEABLE = ("IN_PROGRESS", "ON_HOLD", "COMPLETED")
WAITING = Rating.may_publish & Rating.published_at.is_(None)
STATES: dict[str, ColumnElement[bool]] = {
    "waiting": WAITING,
    "published": Rating.published_at.is_not(None),
    "private": ~Rating.may_publish,
}


def client_out(r: Rating) -> ClientRating:
    plain = {name: getattr(r, name) for name in ("stars", "comment", "may_publish", "public_name", "rated_at")}
    return ClientRating(**plain, is_published=r.published_at is not None)


def public_out(r: Rating) -> PublicRating:
    plain = {name: getattr(r, name) for name in ("stars", "comment", "language", "rated_at", "is_demonstration")}
    return PublicRating(**plain, name=r.public_name or "")


async def of_project(db: AsyncSession, project_id: int) -> Rating | None:
    return await db.scalar(select(Rating).where(Rating.project_id == project_id))


async def _own_project(db: AsyncSession, actor: Actor, reference: str) -> Project:
    row = await db.scalar(select(Project).where(Project.reference == reference, visible_to(actor)).with_for_update())
    if row is None:
        raise not_found()
    return row


async def rate(db: AsyncSession, actor: Actor, reference: str, data: RatingInput) -> None:
    """Gives a rating, or replaces the client's earlier one. The project's lock keeps it to one."""
    await limit("rating", str(actor.user_id), 10, timedelta(hours=1))
    project = await _own_project(db, actor, reference)
    if project.status not in RATEABLE:
        raise AppError(409, "NOT_RATEABLE_YET", "A project can be rated once work has started.")
    values = data.model_dump() | {"public_name": data.public_name if data.may_publish else None}
    row = await of_project(db, project.id)
    if row and all(getattr(row, name) == value for name, value in values.items()):
        return
    before = row and row.stars
    if row is None:
        assert actor.client_id is not None
        row = Rating(project_id=project.id, client_id=actor.client_id, **values)
        db.add(row)
    else:
        for name, value in values.items():
            setattr(row, name, value)
    # Whoever writes it: praise for a house that does not exist must never look real on the website.
    row.is_demonstration = project.is_demonstration
    await db.flush()
    record(
        db, "rating.changed" if before else "rating.given", actor.user_id, ("project", project.id),
        reference=reference, stars=data.stars, before=before,
    )  # fmt: skip
    readers = {*await administrators(db), *await staff_for(db, "project", project.id)}
    about = {"reference": reference, "title": project.title, "stars": str(data.stars)}
    await notify(db, readers, "NEW_RATING", "project", project.id, **about)
    await db.commit()


async def withdraw(db: AsyncSession, actor: Actor, reference: str) -> None:
    project = await _own_project(db, actor, reference)
    row = await of_project(db, project.id)
    if row is None:
        raise not_found()
    record(db, "rating.withdrawn", actor.user_id, ("project", project.id), reference=reference, stars=row.stars)
    await db.delete(row)
    await db.commit()


def _open_to(actor: Actor) -> Any:
    return true() if actor.role == "ADMIN" else Rating.project_id.in_(select(Project.id).where(managed_by(actor)))


def _query(actor: Actor) -> Any:
    return (
        select(Rating, User.full_name, Project, on_website())
        .join(Project, Project.id == Rating.project_id)
        .join(Client, Client.id == Rating.client_id)
        .join(User, User.id == Client.user_id)
        .where(_open_to(actor))
    )


async def list_all(
    db: AsyncSession, actor: Actor, paging: PageQuery, q: str, stars: int | None, state: str | None, sort: str
) -> Page[StaffRating]:
    query = _query(actor)
    if q:
        term = like(q)
        query = query.where(or_(Project.title.ilike(term), User.full_name.ilike(term), Rating.comment.ilike(term)))
    if stars:
        query = query.where(Rating.stars == stars)
    if state:
        query = query.where(STATES[state])
    columns = {"rated_at": Rating.rated_at, "stars": Rating.stars, "project": Project.title, "client": User.full_name}
    rows, total = await fetch_page(db, ordered(query, sort, columns, Rating.id), paging.page, paging.size)
    items = [
        StaffRating(
            **ProjectRating.model_validate(r, from_attributes=True).model_dump(),
            client_name=client, project_reference=p.reference, project_title=p.title, project_is_public=public,
        )
        for r, client, p, public in rows
    ]  # fmt: skip
    return Page(items=items, page=paging.page, page_size=paging.size, total=total)


async def summary(db: AsyncSession, actor: Actor) -> RatingSummary:
    counted = await db.execute(select(Rating.stars, func.count()).where(_open_to(actor)).group_by(Rating.stars))
    by = {stars: count for stars, count in counted}
    total = sum(by.values())
    return RatingSummary(
        count=total,
        average=round(sum(stars * count for stars, count in by.items()) / total, 1) if total else None,
        by_stars=[by.get(stars, 0) for stars in range(1, 6)],
        waiting=await db.scalar(select(func.count()).select_from(Rating).where(_open_to(actor), WAITING)) or 0,
    )


async def set_published(db: AsyncSession, actor: Actor, key: int, version: int, publish: bool) -> None:
    found = (
        await db.execute(
            select(Rating, Project, on_website())
            .join(Project, Project.id == Rating.project_id)
            .where(Rating.id == key)
            .with_for_update(of=Rating)
        )
    ).one_or_none()
    if found is None:
        raise not_found()
    row, project, public = found
    expect(row, version)
    if publish == (row.published_at is not None):
        return
    if publish and not row.may_publish:
        raise AppError(409, "NO_CONSENT", "The client did not allow this rating on the website.")
    if publish and not public:
        raise AppError(409, "PROJECT_NOT_PUBLIC", "Publish the project on the website first.")
    row.published_at, row.published_by = (now(), actor.user_id) if publish else (None, None)
    record(
        db, "rating.published" if publish else "rating.withheld", actor.user_id, ("project", project.id),
        reference=project.reference, stars=row.stars,
    )  # fmt: skip
    if publish:
        client = await db.scalar(select(Client.user_id).where(Client.id == row.client_id))
        assert client is not None
        about = {"reference": project.reference, "title": project.title}
        await notify(db, [client], "RATING_PUBLISHED", "project", project.id, **about)
    await db.commit()
