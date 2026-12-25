from typing import Annotated

from fastapi import APIRouter, Query, Request

from app.core.db import Db
from app.core.inputs import Reference
from app.core.paging import Page, Paging, Search, Sort
from app.modules.auth.actor import ClientOnly, ManagersOnly, StaffOnly
from app.modules.complaints import service
from app.modules.complaints import staff as team
from app.modules.complaints.schemas import (
    ClientComplaint,
    ClientComplaintDetail,
    ComplaintCategory,
    ComplaintEdit,
    ComplaintInput,
    ComplaintStatus,
    ComplaintStatusInput,
    StaffComplaint,
    StaffComplaintDetail,
)
from app.modules.documents.router import RAW_BODY, FileName
from app.modules.documents.schemas import ClientDocument
from app.modules.documents.service import attach, client_out
from app.modules.requests.schemas import Receipt

portal = APIRouter(prefix="/portal/complaints", tags=["Client portal"])
staff = APIRouter(prefix="/complaints", tags=["Complaints, staff"])


@portal.get("")
async def my_complaints(db: Db, actor: ClientOnly) -> list[ClientComplaint]:
    """One's own remarks and complaints."""
    return await service.list_for_client(db, actor)


@portal.post("", status_code=201)
async def send_complaint(data: ComplaintInput, db: Db, actor: ClientOnly) -> Receipt:
    """Sends a remark, complaint, technical problem or suggestion."""
    return Receipt(reference=await service.create(db, actor, data))


@portal.get("/{reference}")
async def my_complaint(reference: Reference, db: Db, actor: ClientOnly) -> ClientComplaintDetail:
    """One remark with its history and files."""
    return await service.get_for_client(db, actor, reference)


@portal.post("/{reference}/files", status_code=201, openapi_extra=RAW_BODY)
async def add_complaint_file(
    reference: Reference, name: FileName, request: Request, db: Db, actor: ClientOnly
) -> ClientDocument:
    """Adds a file to a remark."""
    key = await service.attachable(db, actor, reference)
    return client_out(await attach(db, actor, "complaint", key, name, request.stream()))


@staff.get("")
async def complaints(
    db: Db, actor: StaffOnly, paging: Paging, q: Search = "",
    status: Annotated[list[ComplaintStatus] | None, Query()] = None, category: ComplaintCategory | None = None,
    assignee: int | None = None, unassigned: bool = False, sort: Sort = "-created_at",
) -> Page[StaffComplaint]:  # fmt: skip
    """Remarks and complaints this person may see."""
    return await team.list_all(db, actor, paging, q, list(status or []), category, assignee, unassigned, sort)


@staff.get("/{reference}")
async def complaint(reference: Reference, db: Db, actor: StaffOnly) -> StaffComplaintDetail:
    """One remark with its history and files."""
    return await team.get(db, actor, reference)


@staff.patch("/{reference}", status_code=204)
async def sort_complaint(reference: Reference, data: ComplaintEdit, db: Db, actor: ManagersOnly) -> None:
    """Sets the category, the project or the person responsible."""
    await team.edit(db, actor, reference, data)


@staff.post("/{reference}/status", status_code=204)
async def set_status(reference: Reference, data: ComplaintStatusInput, db: Db, actor: StaffOnly) -> None:
    """Moves a remark forward and tells the client."""
    await service.set_status(db, actor, reference, data.status, data.version)
