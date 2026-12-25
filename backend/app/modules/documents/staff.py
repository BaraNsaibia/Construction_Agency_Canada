"""Files as the team sees them. Contracts, quotations and invoices stay with whoever runs the project."""

from pathlib import Path
from typing import Any

from sqlalchemy import ColumnElement, Text, and_, case, cast, false, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.core import storage
from app.core.clock import now
from app.core.db import fetch_page
from app.core.errors import AppError, not_found
from app.core.paging import Page, PageQuery, like, ordered
from app.modules.audit.service import record
from app.modules.auth.actor import Actor
from app.modules.complaints.models import Complaint
from app.modules.conversations.subjects import complaints_open_to, requests_open_to
from app.modules.documents.models import Document
from app.modules.documents.schemas import DocumentEdit, StaffDocument
from app.modules.documents.service import stored
from app.modules.notifications.service import notify
from app.modules.projects.models import Project, Task
from app.modules.projects.policy import managed_by, visible_to
from app.modules.requests.models import ServiceRequest
from app.modules.users.models import Client, User

PRIVATE = ("CONTRACT", "QUOTATION", "INVOICE")
# What someone on the site adds to a project they work on, without running it.
FROM_SITE = ("PHOTOGRAPH", "PROGRESS_REPORT", "INSPECTION", "ATTACHMENT")
OwnProject, TaskProject = aliased(Project, name="own_project"), aliased(Project, name="task_project")


def _within(model: Any, condition: ColumnElement[bool]) -> Any:
    return select(model.id).where(condition)


def readable(actor: Actor) -> ColumnElement[bool]:
    if actor.role == "ADMIN":
        return Document.id.is_not(None)
    if actor.role == "CLIENT":
        return false()
    seen, run = _within(Project, visible_to(actor)), _within(Project, managed_by(actor))
    project = func.coalesce(Document.project_id, Task.project_id)
    return or_(
        project.in_(run),
        and_(project.in_(seen), Document.category.not_in(PRIVATE)),
        Document.request_id.in_(_within(ServiceRequest, requests_open_to(actor))),
        Document.complaint_id.in_(_within(Complaint, complaints_open_to(actor))),
    )


def _editable(actor: Actor) -> ColumnElement[bool]:
    """Files somebody runs, and the ones they added themselves."""
    if actor.role == "ADMIN":
        return Document.id.is_not(None)
    project = func.coalesce(Document.project_id, Task.project_id)
    return or_(project.in_(_within(Project, managed_by(actor))), Document.uploaded_by == actor.user_id)


OWNER = case(
    (Document.project_id.is_not(None), "project"),
    (Document.request_id.is_not(None), "request"),
    (Document.complaint_id.is_not(None), "complaint"),
    else_="task",
)
CLIENT = func.coalesce(OwnProject.client_id, ServiceRequest.client_id, Complaint.client_id)


def _query(actor: Actor) -> Any:
    return (
        select(
            Document,
            User.full_name,
            OWNER,
            func.coalesce(OwnProject.reference, ServiceRequest.reference, Complaint.reference, cast(Task.id, Text)),
            func.coalesce(OwnProject.title, ServiceRequest.location, Complaint.subject, Task.name),
            func.coalesce(OwnProject.reference, TaskProject.reference),
            CLIENT.is_not(None),
            # Files on a remark or request have no project: unknown means no.
            func.coalesce(_editable(actor), false()),
        )
        .outerjoin(User, User.id == Document.uploaded_by)
        .outerjoin(OwnProject, OwnProject.id == Document.project_id)
        .outerjoin(ServiceRequest, ServiceRequest.id == Document.request_id)
        .outerjoin(Complaint, Complaint.id == Document.complaint_id)
        .outerjoin(Task, Task.id == Document.task_id)
        .outerjoin(TaskProject, TaskProject.id == Task.project_id)
        .where(readable(actor))
    )  # fmt: skip


def _out(actor: Actor, row: Any) -> StaffDocument:
    d, by, owner, reference, title, project, has_client, editable = row
    return StaffDocument(
        **{name: getattr(d, name) for name in ("id", "title", "category", "mime_type", "size_bytes", "created_at")},
        uploaded_by=by,
        owner=owner,
        owner_reference=reference,
        owner_title=title,
        project_reference=project,
        released_to_client_at=d.released_to_client_at,
        can_release=bool(has_client and editable and actor.role != "EMPLOYEE" and owner != "task"),
        can_edit=editable,
    )


async def of(db: AsyncSession, actor: Actor, **owner: int) -> list[StaffDocument]:
    """Files of one record, newest first."""
    ((name, key),) = owner.items()
    query = _query(actor).where(getattr(Document, name) == key)
    return [_out(actor, row) for row in await db.execute(query.order_by(Document.id.desc()).limit(500))]


async def list_all(
    db: AsyncSession, actor: Actor, paging: PageQuery, q: str, category: str | None, project: str | None,
    released: bool | None, sort: str,
) -> Page[StaffDocument]:  # fmt: skip
    query = _query(actor)
    if q:
        term = like(q)
        query = query.where(
            or_(
                Document.title.ilike(term),
                OwnProject.title.ilike(term),
                TaskProject.title.ilike(term),
                ServiceRequest.reference.ilike(term),
                Complaint.reference.ilike(term),
            )
        )
    if category:
        query = query.where(Document.category == category)
    if project:
        query = query.where(func.coalesce(OwnProject.reference, TaskProject.reference) == project)
    if released is not None:
        query = query.where(Document.released_to_client_at.is_not(None) == released)
    columns = {"created_at": Document.created_at, "title": Document.title, "size_bytes": Document.size_bytes}
    rows, total = await fetch_page(db, ordered(query, sort, columns, Document.id), paging.page, paging.size)
    return Page(items=[_out(actor, row) for row in rows], page=paging.page, page_size=paging.size, total=total)


async def open_file(db: AsyncSession, actor: Actor, key: int) -> tuple[Path, Document]:
    row = (await db.execute(_query(actor).where(Document.id == key))).one_or_none()
    if row is None:
        raise not_found()
    return stored(row[0]), row[0]


async def _editing(db: AsyncSession, actor: Actor, key: int) -> tuple[Document, StaffDocument]:
    row = (await db.execute(_query(actor).where(Document.id == key).with_for_update(of=Document))).one_or_none()
    if row is None:
        raise not_found()
    if not row[-1]:
        raise AppError(403, "NOT_ALLOWED", "Your account does not have access to this.")
    return row[0], _out(actor, row)


async def edit(db: AsyncSession, actor: Actor, key: int, data: DocumentEdit) -> None:
    document, _ = await _editing(db, actor, key)
    if actor.role == "EMPLOYEE" and data.category in PRIVATE:
        raise AppError(403, "NOT_ALLOWED", "Your account does not have access to this.")
    document.title, document.category = data.title, data.category
    record(db, "document.edited", actor.user_id, ("document", key), category=data.category)
    await db.commit()


async def release(db: AsyncSession, actor: Actor, key: int, released: bool) -> None:
    """Shows a file to the client, or takes it back. A file the client sent stays theirs to see."""
    document, out = await _editing(db, actor, key)
    if not out.can_release:
        raise AppError(409, "NOT_FOR_CLIENTS", "This file cannot be shared with a client.")
    if document.released_to_client_at and not released:
        sender = await db.scalar(select(User).where(User.id == document.uploaded_by))
        if sender and sender.role.code == "CLIENT":
            raise AppError(409, "SENT_BY_CLIENT", "The client sent this file, so it stays visible to them.")
    if bool(document.released_to_client_at) == released:
        return
    document.released_to_client_at = now() if released else None
    record(db, "document.released" if released else "document.withheld", actor.user_id, ("document", key))
    if released:
        client = select(CLIENT).select_from(Document).outerjoin(OwnProject, OwnProject.id == Document.project_id)
        client = client.outerjoin(ServiceRequest, ServiceRequest.id == Document.request_id)
        client = client.outerjoin(Complaint, Complaint.id == Document.complaint_id).where(Document.id == key)
        reader = await db.scalar(select(Client.user_id).where(Client.id == client.scalar_subquery()))
        owner_id = document.project_id or document.request_id or document.complaint_id
        assert reader and owner_id and out.owner != "task"
        await notify(
            db, [reader], "DOCUMENT_RELEASED", out.owner, owner_id, reference=out.owner_reference, title=out.owner_title
        )
    await db.commit()


async def remove(db: AsyncSession, actor: Actor, key: int) -> None:
    document, out = await _editing(db, actor, key)
    if out.released_to_client_at and actor.role != "ADMIN":
        raise AppError(409, "ALREADY_SHARED", "The client can see this file. Take it back first.")
    await db.delete(document)
    # The title stays in the log, so a missing file can be explained later.
    record(db, "document.deleted", actor.user_id, ("document", key), title=document.title, owner=out.owner_reference)
    await db.commit()
    storage.remove(document.storage_key)
