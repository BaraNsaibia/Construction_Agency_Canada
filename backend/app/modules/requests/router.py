from typing import Annotated

from fastapi import APIRouter, Query, Request

from app.core.db import Db
from app.core.inputs import Reference
from app.core.paging import Page, Paging, Search, Sort
from app.modules.auth.actor import AdminOnly, ClientOnly, ManagersOnly
from app.modules.documents.router import RAW_BODY, FileName
from app.modules.documents.schemas import ClientDocument
from app.modules.documents.service import attach, client_out
from app.modules.projects.manage import convert as convert_request
from app.modules.projects.staff_schemas import ConvertInput
from app.modules.requests import service
from app.modules.requests import staff as staff_service
from app.modules.requests.schemas import (
    AssignInput,
    ClientRequest,
    ClientRequestDetail,
    DecisionInput,
    Receipt,
    RequestInput,
    RequestReviewInput,
    RequestStatus,
    StaffRequest,
    StaffRequestDetail,
)

portal = APIRouter(prefix="/portal/requests", tags=["Client portal"])
staff = APIRouter(prefix="/requests", tags=["Requests, staff"])


@portal.get("")
async def my_requests(db: Db, actor: ClientOnly) -> list[ClientRequest]:
    """One's own requests."""
    return await service.list_for_client(db, actor)


@portal.post("", status_code=201)
async def send_request(data: RequestInput, db: Db, actor: ClientOnly) -> Receipt:
    """Sends a construction request."""
    return Receipt(reference=await service.create_for_client(db, actor, data))


@portal.get("/{reference}")
async def my_request(reference: Reference, db: Db, actor: ClientOnly) -> ClientRequestDetail:
    """One request with its history, files and issued quotations."""
    return await service.get_for_client(db, actor, reference)


@portal.post("/{reference}/withdraw", status_code=204)
async def withdraw(reference: Reference, db: Db, actor: ClientOnly) -> None:
    """Withdraws a request that is not decided yet."""
    await service.withdraw(db, actor, reference)


@portal.post("/{reference}/files", status_code=201, openapi_extra=RAW_BODY)
async def add_file(reference: Reference, name: FileName, request: Request, db: Db, actor: ClientOnly) -> ClientDocument:
    """Adds a file to a request: the plain bytes, with the name in X-File-Name."""
    key = await service.attachable(db, actor, reference)
    return client_out(await attach(db, actor, "request", key, name, request.stream()))


@staff.get("")
async def requests(
    db: Db, actor: ManagersOnly, paging: Paging, q: Search = "",
    status: Annotated[list[RequestStatus] | None, Query()] = None,
    service_code: Annotated[str | None, Query(alias="service", max_length=40)] = None, unassigned: bool = False,
    sort: Sort = "-created_at",
) -> Page[StaffRequest]:  # fmt: skip
    """Construction requests. A project manager sees the ones assigned to them."""
    return await staff_service.list_all(db, actor, paging, q, list(status or []), service_code, unassigned, sort)


@staff.get("/{reference}")
async def request_detail(reference: Reference, db: Db, actor: ManagersOnly) -> StaffRequestDetail:
    """One request with its history, files, quotations and the steps that are possible now."""
    return await staff_service.get(db, actor, reference)


@staff.post("/{reference}/approve", status_code=204)
async def approve(reference: Reference, data: DecisionInput, db: Db, actor: AdminOnly) -> None:
    """Approves a request and tells the client."""
    await staff_service.decide(db, actor, reference, "APPROVED", data)


@staff.post("/{reference}/reject", status_code=204)
async def reject(reference: Reference, data: DecisionInput, db: Db, actor: AdminOnly) -> None:
    """Rejects a request, with the reason the client will read."""
    await staff_service.decide(db, actor, reference, "REJECTED", data)


@staff.post("/{reference}/assign", status_code=204)
async def assign(reference: Reference, data: AssignInput, db: Db, actor: AdminOnly) -> None:
    """Makes a project manager responsible for a request."""
    await staff_service.assign(db, actor, reference, data.employee_id)


@staff.post("/{reference}/convert", status_code=201)
async def convert(reference: Reference, data: ConvertInput, db: Db, actor: AdminOnly) -> Receipt:
    """Turns an approved request into a project. Both change together, or neither does."""
    return Receipt(reference=await convert_request(db, actor, reference, data))


@staff.post("/{reference}/status", status_code=204)
async def review(reference: Reference, data: RequestReviewInput, db: Db, actor: ManagersOnly) -> None:
    """Starts the review, or asks the client for more information."""
    await service.review(db, actor, reference, data)
