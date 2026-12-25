from typing import Annotated

from fastapi import APIRouter, Response
from fastapi.responses import FileResponse
from pydantic import StringConstraints

from app.core.db import Db
from app.core.inputs import Reference
from app.core.paging import Page, Paging, Search, Sort
from app.modules.auth.actor import AdminOnly, ManagersOnly, StaffOnly
from app.modules.catalog import service
from app.modules.catalog.schemas import (
    Company,
    CompanyInput,
    CostItemCategory,
    CostItemInput,
    CostItemRow,
    Enquiry,
    HandledInput,
    NewCostItem,
    NewService,
    Publishing,
    PublishingInput,
    ServiceInput,
    ServiceRow,
    Site,
)

public = APIRouter(prefix="/public", tags=["Website"])
staff = APIRouter(tags=["Setup, staff"])


@public.get("/site")
async def site(db: Db, response: Response) -> Site:
    """Company details, opening hours, services and published projects."""
    response.headers["Cache-Control"] = "public, max-age=30"
    return await service.site(db)


@public.get("/projects/{slug}/image", response_class=FileResponse)
async def image(slug: Annotated[str, StringConstraints(max_length=60)], db: Db) -> FileResponse:
    """The picture of a published project."""
    path, document = await service.cover(db, slug)
    return FileResponse(path, media_type=document.mime_type, headers={"Cache-Control": "public, max-age=300"})


@staff.get("/services")
async def services(db: Db, _: StaffOnly) -> list[ServiceRow]:
    """Every service, also the ones not offered now."""
    return await service.list_services(db)


@staff.post("/services", status_code=204)
async def add_service(data: NewService, db: Db, actor: AdminOnly) -> None:
    """Adds a service."""
    await service.add_service(db, actor, data)


@staff.patch("/services/{code}", status_code=204)
async def edit_service(code: str, data: ServiceInput, db: Db, actor: AdminOnly) -> None:
    """Changes a service or stops offering it."""
    await service.edit_service(db, actor, code, data)


@staff.get("/company")
async def company(db: Db, _: AdminOnly) -> Company | None:
    """The company details, or nothing in a new installation."""
    return await service.company(db)


@staff.patch("/company", status_code=204)
async def edit_company(data: CompanyInput, db: Db, actor: AdminOnly) -> None:
    """Enters or changes the company details."""
    await service.edit_company(db, actor, data)


@staff.get("/cost-items")
async def cost_items(
    db: Db, _: ManagersOnly, paging: Paging, q: Search = "", category: CostItemCategory | None = None,
    is_active: bool | None = None, sort: Sort = "code",
) -> Page[CostItemRow]:  # fmt: skip
    """The price list used by quotations and estimates."""
    return await service.list_cost_items(db, paging, q, category, is_active, sort)


@staff.post("/cost-items", status_code=204)
async def add_cost_item(data: NewCostItem, db: Db, actor: AdminOnly) -> None:
    """Adds a price with its source and date."""
    await service.add_cost_item(db, actor, data)


@staff.patch("/cost-items/{code}", status_code=204)
async def edit_cost_item(code: str, data: CostItemInput, db: Db, actor: AdminOnly) -> None:
    """Changes a price."""
    await service.edit_cost_item(db, actor, code, data)


@staff.get("/enquiries")
async def enquiries(db: Db, _: AdminOnly, paging: Paging, q: Search = "", handled: bool | None = None) -> Page[Enquiry]:
    """Questions sent from the website."""
    return await service.list_enquiries(db, paging, q, handled)


@staff.post("/enquiries/{enquiry_id}/handled", status_code=204)
async def handled(enquiry_id: int, data: HandledInput, db: Db, actor: AdminOnly) -> None:
    """Marks a question as handled, or open again."""
    await service.set_handled(db, actor, enquiry_id, data.handled)


@staff.get("/projects/{reference}/website")
async def publishing(reference: Reference, db: Db, _: AdminOnly) -> Publishing:
    """How a project appears on the public website."""
    return await service.publishing(db, reference)


@staff.put("/projects/{reference}/website", status_code=204)
async def publish(reference: Reference, data: PublishingInput, db: Db, actor: AdminOnly) -> None:
    """Publishes a project on the website, or takes it down."""
    await service.publish(db, actor, reference, data)
