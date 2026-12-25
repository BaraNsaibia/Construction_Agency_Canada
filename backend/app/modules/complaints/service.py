from datetime import timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.changes import expect
from app.core.errors import AppError, not_found
from app.core.rate_limit import limit
from app.modules.audit.service import record
from app.modules.auth.actor import Actor
from app.modules.complaints.models import Complaint, ComplaintStatusChange
from app.modules.complaints.schemas import ClientComplaint, ClientComplaintDetail, ComplaintInput, ComplaintStep
from app.modules.conversations.subjects import complaints_open_to, staff_for
from app.modules.documents import service as documents
from app.modules.notifications.service import administrators, notify
from app.modules.projects.models import Project
from app.modules.projects.policy import visible_to
from app.modules.users.models import Client

# One step forward at a time. A solution that did not work reopens the work.
NEXT = {
    "NEW": {"UNDER_REVIEW"},
    "UNDER_REVIEW": {"IN_PROGRESS"},
    "IN_PROGRESS": {"RESOLVED"},
    "RESOLVED": {"CLOSED", "IN_PROGRESS"},
    "CLOSED": set[str](),
}


def _common(c: Complaint, project: Project | None) -> dict[str, object]:
    plain = {name: getattr(c, name) for name in ("reference", "category", "subject", "status", "created_at")}
    return plain | {"project_reference": project and project.reference, "project_title": project and project.title}


async def create(db: AsyncSession, actor: Actor, data: ComplaintInput) -> str:
    await limit("complaint", str(actor.user_id), 10, timedelta(hours=1))
    project = None
    if data.project:
        project = await db.scalar(select(Project).where(Project.reference == data.project, visible_to(actor)))
        if project is None:
            raise not_found()
    row = Complaint(
        client_id=actor.client_id,
        project_id=project and project.id,
        **data.model_dump(exclude={"project"}),
    )
    db.add(row)
    await db.flush()
    await db.refresh(row, ["reference"])
    db.add(ComplaintStatusChange(complaint_id=row.id, to_status="NEW", changed_by=actor.user_id))
    record(db, "complaint.created", actor.user_id, ("complaint", row.id), category=row.category)
    about = {"reference": row.reference, "title": row.subject}
    # Administrators always hear about a new remark, even when a project manager is responsible.
    readers = {*await administrators(db), *await staff_for(db, "complaint", row.id)}
    await notify(db, readers, "NEW_COMPLAINT", "complaint", row.id, **about, category=row.category)
    await notify(db, [actor.user_id], "COMPLAINT_RECEIVED", "complaint", row.id, **about)
    await db.commit()
    return row.reference


async def list_for_client(db: AsyncSession, actor: Actor) -> list[ClientComplaint]:
    rows = await db.execute(
        select(Complaint, Project)
        .outerjoin(Project, Project.id == Complaint.project_id)
        .where(Complaint.client_id == actor.client_id)
        .order_by(Complaint.created_at.desc(), Complaint.id.desc())
    )
    return [ClientComplaint(**_common(c, p)) for c, p in rows]


async def get_for_client(db: AsyncSession, actor: Actor, reference: str) -> ClientComplaintDetail:
    row = (
        await db.execute(
            select(Complaint, Project)
            .outerjoin(Project, Project.id == Complaint.project_id)
            .where(Complaint.reference == reference, Complaint.client_id == actor.client_id)
        )
    ).one_or_none()
    if row is None:
        raise not_found()
    complaint, project = row
    steps = await db.scalars(
        select(ComplaintStatusChange)
        .where(ComplaintStatusChange.complaint_id == complaint.id)
        .order_by(ComplaintStatusChange.id)
    )
    return ClientComplaintDetail(
        **_common(complaint, project),
        description=complaint.description,
        history=[ComplaintStep(status=s.to_status, created_at=s.created_at) for s in steps],
        documents=await documents.released(db, complaint_id=complaint.id),
    )


async def attachable(db: AsyncSession, actor: Actor, reference: str) -> int:
    row = await db.scalar(
        select(Complaint).where(Complaint.reference == reference, Complaint.client_id == actor.client_id)
    )
    if row is None:
        raise not_found()
    if row.status == "CLOSED":
        raise AppError(409, "CONVERSATION_CLOSED", "This remark is closed.")
    return row.id


async def set_status(db: AsyncSession, actor: Actor, reference: str, status: str, version: int) -> None:
    row = await db.scalar(
        select(Complaint).where(Complaint.reference == reference, complaints_open_to(actor)).with_for_update()
    )
    if row is None:
        raise not_found()
    expect(row, version)
    if status not in NEXT[row.status]:
        raise AppError(409, "STATUS_REFUSED", "The remark cannot take this step from its current status.")
    db.add(
        ComplaintStatusChange(complaint_id=row.id, from_status=row.status, to_status=status, changed_by=actor.user_id)
    )
    record(db, "complaint.status", actor.user_id, ("complaint", row.id), before=row.status, after=status)
    row.status = status
    client = await db.scalar(select(Client.user_id).where(Client.id == row.client_id))
    assert client is not None
    await notify(
        db, [client], "COMPLAINT_STATUS", "complaint", row.id, reference=row.reference, title=row.subject, status=status
    )
    await db.commit()
