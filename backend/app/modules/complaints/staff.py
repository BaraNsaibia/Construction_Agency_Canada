"""Remarks and complaints as the team works on them."""

from typing import Any

from sqlalchemy import ColumnElement, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.core.changes import expect
from app.core.db import fetch_page
from app.core.errors import not_found
from app.core.paging import Page, PageQuery, like, ordered
from app.modules.audit.service import record
from app.modules.auth.actor import Actor
from app.modules.complaints.models import Complaint, ComplaintStatusChange
from app.modules.complaints.schemas import ComplaintEdit, StaffComplaint, StaffComplaintDetail, StaffComplaintStep
from app.modules.complaints.service import NEXT
from app.modules.conversations.subjects import complaints_open_to
from app.modules.documents import staff as documents
from app.modules.notifications.service import notify
from app.modules.projects.models import Project
from app.modules.projects.policy import managed_by
from app.modules.users.models import Client, Employee, User
from app.modules.users.people import working

ClientUser, Assignee, AssigneeUser = aliased(User), aliased(Employee), aliased(User)


def _sortable(actor: Actor) -> ColumnElement[bool]:
    managed = select(Project.id).where(managed_by(actor))
    return Complaint.id.is_not(None) if actor.role == "ADMIN" else Complaint.project_id.in_(managed)


def _query(actor: Actor) -> Any:
    return (
        select(Complaint, Project, ClientUser, Client.phone, AssigneeUser.full_name, _sortable(actor))
        .join(Client, Client.id == Complaint.client_id)
        .join(ClientUser, ClientUser.id == Client.user_id)
        .outerjoin(Project, Project.id == Complaint.project_id)
        .outerjoin(Assignee, Assignee.id == Complaint.assignee_id)
        .outerjoin(AssigneeUser, AssigneeUser.id == Assignee.user_id)
        .where(complaints_open_to(actor))
    )


def _row(c: Complaint, project: Project | None, client: User, assignee: str | None) -> dict[str, Any]:
    plain = ("reference", "category", "subject", "status", "created_at", "client_id", "assignee_id", "is_demonstration")
    return {name: getattr(c, name) for name in plain} | {
        "project_reference": project and project.reference,
        "project_title": project and project.title,
        "client_name": client.full_name,
        "assignee_name": assignee,
    }


async def list_all(
    db: AsyncSession, actor: Actor, paging: PageQuery, q: str, status: list[str], category: str | None,
    assignee: int | None, unassigned: bool, sort: str,
) -> Page[StaffComplaint]:  # fmt: skip
    query = _query(actor)
    if q:
        term = like(q)
        query = query.where(
            or_(
                Complaint.reference.ilike(term),
                Complaint.subject.ilike(term),
                Complaint.description.ilike(term),
                ClientUser.full_name.ilike(term),
                Project.title.ilike(term),
            )
        )
    if status:
        query = query.where(Complaint.status.in_(status))
    if category:
        query = query.where(Complaint.category == category)
    if unassigned:
        query = query.where(Complaint.assignee_id.is_(None))
    elif assignee:
        query = query.where(Complaint.assignee_id == assignee)
    columns = {
        "created_at": Complaint.created_at, "subject": Complaint.subject, "status": Complaint.status,
        "client": ClientUser.full_name, "category": Complaint.category,
    }  # fmt: skip
    rows, total = await fetch_page(db, ordered(query, sort, columns, Complaint.id), paging.page, paging.size)
    items = [StaffComplaint(**_row(c, p, client, assignee)) for c, p, client, _, assignee, _ in rows]
    return Page(items=items, page=paging.page, page_size=paging.size, total=total)


async def get(db: AsyncSession, actor: Actor, reference: str) -> StaffComplaintDetail:
    row = (await db.execute(_query(actor).where(Complaint.reference == reference))).one_or_none()
    if row is None:
        raise not_found()
    c, project, client, phone, assignee, sortable = row
    steps = await db.execute(
        select(ComplaintStatusChange, User.full_name)
        .outerjoin(User, User.id == ComplaintStatusChange.changed_by)
        .where(ComplaintStatusChange.complaint_id == c.id)
        .order_by(ComplaintStatusChange.id)
    )
    return StaffComplaintDetail(
        **_row(c, project, client, assignee),
        description=c.description,
        client_email=client.email,
        client_phone=phone,
        history=[StaffComplaintStep(status=s.to_status, created_at=s.created_at, changed_by=by) for s, by in steps],
        documents=await documents.of(db, actor, complaint_id=c.id),
        version=c.version,
        next=sorted(NEXT[c.status]),
        can_sort=bool(sortable),
    )


async def edit(db: AsyncSession, actor: Actor, reference: str, data: ComplaintEdit) -> None:
    c = await db.scalar(select(Complaint).where(Complaint.reference == reference, _sortable(actor)).with_for_update())
    if c is None:
        raise not_found()
    expect(c, data.version)
    before = {"category": c.category, "assignee": c.assignee_id}
    after = {"category": data.category, "assignee": data.assignee_id}
    if before == after:
        return
    if data.assignee_id and data.assignee_id != c.assignee_id:
        person = await working(db, data.assignee_id, "assignee_id")
        if person.id != actor.user_id:
            await notify(db, [person.id], "COMPLAINT_ASSIGNED", "complaint", c.id, reference=reference, title=c.subject)
    c.category, c.assignee_id = data.category, data.assignee_id
    record(db, "complaint.sorted", actor.user_id, ("complaint", c.id), before=before, after=after)
    await db.commit()
