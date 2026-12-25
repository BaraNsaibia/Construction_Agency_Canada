from typing import Annotated

from fastapi import APIRouter, Query

from app.core.db import Db
from app.core.inputs import Reference
from app.core.paging import Page, Paging, Search, Sort
from app.modules.auth.actor import AdminOnly, ClientOnly, ManagersOnly
from app.modules.ratings import service
from app.modules.ratings.schemas import RatingInput, RatingState, RatingSummary, StaffRating

portal = APIRouter(prefix="/portal/projects", tags=["Client portal"])
staff = APIRouter(prefix="/ratings", tags=["Ratings, staff"])
Version = Annotated[int, Query(ge=1, description="The version you are looking at")]


@portal.put("/{reference}/rating", status_code=204)
async def rate(reference: Reference, data: RatingInput, db: Db, actor: ClientOnly) -> None:
    """Rates one's own project from 1 to 5 stars, or changes that rating. A changed one leaves the website."""
    await service.rate(db, actor, reference, data)


@portal.delete("/{reference}/rating", status_code=204)
async def withdraw(reference: Reference, db: Db, actor: ClientOnly) -> None:
    """Takes one's own rating back, from the website as well."""
    await service.withdraw(db, actor, reference)


@staff.get("")
async def ratings(
    db: Db, actor: ManagersOnly, paging: Paging, q: Search = "", stars: Annotated[int | None, Query(ge=1, le=5)] = None,
    state: RatingState | None = None, sort: Sort = "-rated_at",
) -> Page[StaffRating]:  # fmt: skip
    """Ratings by clients. Administrators see all, managers those of the projects they run."""
    return await service.list_all(db, actor, paging, q, stars, state, sort)


@staff.get("/summary")
async def summary(db: Db, actor: ManagersOnly) -> RatingSummary:
    """The average and how many clients gave each number of stars, among the ratings this person may see."""
    return await service.summary(db, actor)


@staff.post("/{rating_id}/publish", status_code=204)
async def publish(rating_id: int, version: Version, db: Db, actor: AdminOnly) -> None:
    """Shows a rating on the website. Refused without the client's consent."""
    await service.set_published(db, actor, rating_id, version, True)


@staff.post("/{rating_id}/withhold", status_code=204)
async def withhold(rating_id: int, version: Version, db: Db, actor: AdminOnly) -> None:
    """Takes a rating off the website."""
    await service.set_published(db, actor, rating_id, version, False)
