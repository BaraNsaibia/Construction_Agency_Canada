from collections.abc import Sequence
from typing import Annotated

from fastapi import APIRouter, Header
from fastapi.responses import FileResponse

from app.core.db import Db
from app.core.inputs import Reference
from app.core.paging import Page, Paging, Search, Sort
from app.modules.auth.actor import ClientOnly, ManagersOnly, StaffOnly
from app.modules.documents import service
from app.modules.documents import staff as staff_service
from app.modules.documents.schemas import Category, ClientDocumentWithOwner, DocumentEdit, StaffDocument

portal = APIRouter(prefix="/portal/documents", tags=["Client portal"])
FileName = Annotated[str, Header(alias="X-File-Name", max_length=1000, description="Percent-encoded file name")]
# The body is the file itself, so it can be checked and stored as it arrives.
RAW_BODY = {
    "requestBody": {
        "required": True,
        "content": {"application/octet-stream": {"schema": {"type": "string", "format": "binary"}}},
    }
}


@portal.get("")
async def my_documents(db: Db, actor: ClientOnly) -> Sequence[ClientDocumentWithOwner]:
    """Files released to this client, and the ones they sent."""
    return await service.list_for_client(db, actor)


@portal.get("/{document_id}/content", response_class=FileResponse)
async def content(document_id: int, db: Db, actor: ClientOnly) -> FileResponse:
    """Always sent as a download, so a file can never run as a page of our site."""
    path, document = await service.open_for_client(db, actor, document_id)
    return FileResponse(path, media_type=document.mime_type, filename=document.original_name)


staff = APIRouter(prefix="/documents", tags=["Documents, staff"])


@staff.get("")
async def documents(
    db: Db, actor: StaffOnly, paging: Paging, q: Search = "", category: Category | None = None,
    project: Reference | None = None, released: bool | None = None, sort: Sort = "-created_at",
) -> Page[StaffDocument]:  # fmt: skip
    """Files of the projects, requests, remarks and tasks this person may see."""
    return await staff_service.list_all(db, actor, paging, q, category, project, released, sort)


@staff.get("/{document_id}/content", response_class=FileResponse)
async def staff_content(document_id: int, db: Db, actor: StaffOnly) -> FileResponse:
    """The file itself, after a permission check."""
    path, document = await staff_service.open_file(db, actor, document_id)
    return FileResponse(path, media_type=document.mime_type, filename=document.original_name)


@staff.patch("/{document_id}", status_code=204)
async def edit(document_id: int, data: DocumentEdit, db: Db, actor: StaffOnly) -> None:
    """Changes the title or category."""
    await staff_service.edit(db, actor, document_id, data)


@staff.post("/{document_id}/release", status_code=204)
async def release(document_id: int, db: Db, actor: ManagersOnly) -> None:
    """Lets the client see a file."""
    await staff_service.release(db, actor, document_id, True)


@staff.post("/{document_id}/withhold", status_code=204)
async def withhold(document_id: int, db: Db, actor: ManagersOnly) -> None:
    """Takes a file back from the client."""
    await staff_service.release(db, actor, document_id, False)


@staff.delete("/{document_id}", status_code=204)
async def remove(document_id: int, db: Db, actor: StaffOnly) -> None:
    """Deletes a file. Its title stays in the activity log."""
    await staff_service.remove(db, actor, document_id)
