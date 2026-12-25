"""Files a client may see: those of their own records, once released to them."""

import re
from collections.abc import AsyncIterator, Sequence
from datetime import timedelta
from pathlib import Path
from typing import Any, Literal
from urllib.parse import unquote

from sqlalchemy import and_, case, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import storage
from app.core.clock import now
from app.core.errors import AppError, not_found
from app.core.rate_limit import limit
from app.modules.audit.service import record
from app.modules.auth.actor import Actor
from app.modules.complaints.models import Complaint
from app.modules.documents.models import Document
from app.modules.documents.schemas import Category, ClientDocument, ClientDocumentWithOwner
from app.modules.projects.models import Project
from app.modules.projects.policy import visible_to
from app.modules.requests.models import ServiceRequest

Owner = Literal["project", "request", "complaint", "task"]
COLUMNS = {
    "project": Document.project_id,
    "request": Document.request_id,
    "complaint": Document.complaint_id,
    "task": Document.task_id,
}
MAX_FILES, MAX_STAFF_FILES = 20, 500
# Endings that agree with what the file contains. Any other name gets the right ending added.
_ENDINGS = {"jpg": {".jpg", ".jpeg"}, "heic": {".heic", ".heif"}}


def clean_name(header: str, extension: str) -> str:
    name = re.split(r"[\\/]", unquote(header, errors="replace"))[-1]
    name = " ".join("".join(c for c in name if c.isprintable()).split()).strip(". ") or "file"
    suffix = Path(name).suffix.lower()
    if suffix in _ENDINGS.get(extension, {f".{extension}"}):
        return name[: -len(suffix)][:150].rstrip() + suffix
    return f"{name[:150].rstrip()}.{extension}"


async def attach(
    db: AsyncSession,
    actor: Actor,
    owner: Owner,
    key: int,
    name: str,
    chunks: AsyncIterator[bytes],
    category: Category = "ATTACHMENT",
    released: bool = True,
) -> Document:
    """The caller has already checked that the person may add files to this record."""
    staff = actor.role != "CLIENT"
    await limit("upload", str(actor.user_id), 300 if staff else 60, timedelta(hours=1))
    column, most = COLUMNS[owner], MAX_STAFF_FILES if staff else MAX_FILES
    full = AppError(409, "TOO_MANY_FILES", f"A record can have at most {most} files.")
    count = select(func.count()).where(column == key)
    if (await db.scalar(count) or 0) >= most:
        raise full
    # A slow upload must not hold a database connection.
    await db.rollback()
    file = await storage.save(chunks)
    try:
        await db.execute(select(func.pg_advisory_xact_lock(func.hashtext(f"files:{owner}:{key}"))))
        if (await db.scalar(count) or 0) >= most:
            raise full
        title = clean_name(name, file.extension)
        row = Document(
            uploaded_by=actor.user_id,
            category=category,
            title=title,
            original_name=title,
            storage_key=file.key,
            mime_type=file.mime_type,
            size_bytes=file.size,
            sha256=file.sha256,
            released_to_client_at=now() if released else None,
            **{f"{owner}_id": key},
        )
        db.add(row)
        await db.flush()
        record(db, "document.uploaded", actor.user_id, ("document", row.id), owner=owner, size=file.size)
        await db.commit()
    except BaseException:
        storage.remove(file.key)
        raise
    return row


def client_out(row: Document) -> ClientDocument:
    return ClientDocument.model_validate(row, from_attributes=True)


async def released(db: AsyncSession, **owner: int) -> list[ClientDocument]:
    """Released files of one record, newest first. The caller has already checked access to it."""
    query = select(Document).filter_by(**owner).where(Document.released_to_client_at.is_not(None))
    return [client_out(d) for d in await db.scalars(query.order_by(Document.created_at.desc(), Document.id.desc()))]


def _own(actor: Actor) -> Any:
    return and_(
        Document.released_to_client_at.is_not(None),
        or_(
            ServiceRequest.client_id == actor.client_id,
            Complaint.client_id == actor.client_id,
            and_(Project.id.is_not(None), visible_to(actor)),
        ),
    )


def _client_query(actor: Actor, *columns: Any) -> Any:
    return (
        select(Document, *columns)
        .outerjoin(ServiceRequest, ServiceRequest.id == Document.request_id)
        .outerjoin(Complaint, Complaint.id == Document.complaint_id)
        .outerjoin(Project, Project.id == Document.project_id)
        .where(_own(actor))
        .order_by(Document.created_at.desc(), Document.id.desc())
    )


async def list_for_client(db: AsyncSession, actor: Actor) -> Sequence[ClientDocumentWithOwner]:
    kind = case(
        (Document.project_id.is_not(None), "project"),
        (Document.request_id.is_not(None), "request"),
        else_="complaint",
    )
    reference = func.coalesce(Project.reference, ServiceRequest.reference, Complaint.reference)
    title = func.coalesce(Project.title, ServiceRequest.location, Complaint.subject)
    rows = await db.execute(_client_query(actor, kind, reference, title).limit(500))
    return [
        ClientDocumentWithOwner(**client_out(d).model_dump(), owner=o, owner_reference=r, owner_title=t)
        for d, o, r, t in rows
    ]


async def open_for_client(db: AsyncSession, actor: Actor, key: int) -> tuple[Path, Document]:
    document = await db.scalar(_client_query(actor).where(Document.id == key))
    if document is None:
        raise not_found()
    return stored(document), document


def stored(document: Document) -> Path:
    path = storage.path_of(document.storage_key)
    if not path.is_file():
        raise AppError(410, "FILE_MISSING", "This file is no longer in our storage. Please contact us.")
    return path
