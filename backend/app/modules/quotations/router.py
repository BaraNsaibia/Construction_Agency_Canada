from typing import Annotated

from fastapi import APIRouter, Query

from app.core.db import Db
from app.core.inputs import Reference
from app.core.paging import Page, Paging, Search, Sort
from app.modules.auth.actor import AdminOnly, ClientOnly, ManagersOnly
from app.modules.quotations import service
from app.modules.quotations.schemas import (
    QuotationEdit,
    QuotationInput,
    QuotationStatus,
    StaffQuotation,
    StaffQuotationDetail,
)
from app.modules.requests.schemas import Receipt

portal = APIRouter(prefix="/portal/quotations", tags=["Client portal"])
staff = APIRouter(tags=["Quotations, staff"])
Version = Annotated[int, Query(ge=1, description="The version you are looking at")]


@portal.post("/{reference}/accept", status_code=204)
async def accept(reference: Reference, db: Db, actor: ClientOnly) -> None:
    """Accepts an issued quotation that is still valid."""
    await service.answer(db, actor, reference, True)


@portal.post("/{reference}/decline", status_code=204)
async def decline(reference: Reference, db: Db, actor: ClientOnly) -> None:
    """Declines an issued quotation."""
    await service.answer(db, actor, reference, False)


@staff.get("/quotations")
async def quotations(
    db: Db, actor: ManagersOnly, paging: Paging, q: Search = "", status: QuotationStatus | None = None,
    sort: Sort = "-created_at",
) -> Page[StaffQuotation]:  # fmt: skip
    """Quotations. A project manager sees the ones of their requests."""
    return await service.list_for_staff(db, actor, paging, q, status, sort)


@staff.post("/requests/{reference}/quotations", status_code=201)
async def draft(reference: Reference, data: QuotationInput, db: Db, actor: ManagersOnly) -> Receipt:
    """Starts a draft quotation for a request."""
    return Receipt(reference=await service.create(db, actor, reference, data))


@staff.get("/quotations/{reference}")
async def quotation(reference: Reference, db: Db, actor: ManagersOnly) -> StaffQuotationDetail:
    """One quotation with its lines and totals, calculated by the database."""
    return await service.get(db, actor, reference)


@staff.patch("/quotations/{reference}", status_code=204)
async def edit(reference: Reference, data: QuotationEdit, db: Db, actor: ManagersOnly) -> None:
    """Changes a draft."""
    await service.edit(db, actor, reference, data, data.version)


@staff.delete("/quotations/{reference}", status_code=204)
async def remove(reference: Reference, version: Version, db: Db, actor: ManagersOnly) -> None:
    """Deletes a draft."""
    await service.remove(db, actor, reference, version)


@staff.post("/quotations/{reference}/issue", status_code=204)
async def issue(reference: Reference, version: Version, db: Db, actor: AdminOnly) -> None:
    """Sends a quotation to the client. From here on it cannot change."""
    await service.issue(db, actor, reference, version)
