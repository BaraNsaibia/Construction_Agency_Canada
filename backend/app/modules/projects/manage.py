"""Creating, changing, archiving and deleting projects."""

from datetime import date
from decimal import Decimal
from typing import Any

from sqlalchemy import delete, func, or_, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import storage
from app.core.changes import expect
from app.core.clock import now, today
from app.core.errors import AppError, not_found
from app.modules.audit.service import record
from app.modules.auth.actor import Actor
from app.modules.building.models import files_of
from app.modules.complaints.models import Complaint
from app.modules.conversations.models import InternalNote, Message
from app.modules.documents.models import Document
from app.modules.notifications.service import notify
from app.modules.projects.models import CostEntry, Milestone, Project, ProjectMember, Task
from app.modules.projects.policy import lock_managed
from app.modules.projects.staff_schemas import ConvertInput, NewProject, ProjectEdit, ProjectInput
from app.modules.ratings.models import Rating
from app.modules.requests import service as requests
from app.modules.requests.models import Service, ServiceRequest
from app.modules.reservations.models import Reservation
from app.modules.users.models import Client
from app.modules.users.people import MANAGERS, working


def about(project: Project) -> dict[str, str]:
    return {"reference": project.reference, "title": project.title}


async def client_user(db: AsyncSession, client_id: int | None) -> int | None:
    return await db.scalar(select(Client.user_id).where(Client.id == client_id)) if client_id else None


async def _service_id(db: AsyncSession, code: str | None) -> int | None:
    if code is None:
        return None
    found = await db.scalar(select(Service.id).where(Service.code == code))
    if found is None:
        raise AppError(422, "VALIDATION_FAILED", "This service does not exist.", {"service": "unknown"})
    return found


async def _values(db: AsyncSession, data: ProjectInput) -> dict[str, Any]:
    values = data.model_dump(include=set(ProjectInput.model_fields) - {"service"})
    return values | {"description": data.description or "", "service_id": await _service_id(db, data.service)}


async def _open(
    db: AsyncSession, actor: Actor, data: ProjectInput, manager_id: int | None, client_id: int | None,
    source: int | None,
) -> Project:  # fmt: skip
    row = Project(client_id=client_id, source_request_id=source, **await _values(db, data))
    db.add(row)
    await db.flush()
    await db.refresh(row, ["reference"])
    record(db, "project.created", actor.user_id, ("project", row.id), reference=row.reference)
    if manager_id:
        manager = await working(db, manager_id, "manager_id", *MANAGERS)
        db.add(ProjectMember(project_id=row.id, employee_id=manager_id, role="MANAGER"))
        if manager.id != actor.user_id:
            await notify(db, [manager.id], "PROJECT_ASSIGNED", "project", row.id, **about(row))
    return row


async def _existing_client(db: AsyncSession, client_id: int | None) -> None:
    if client_id and await client_user(db, client_id) is None:
        raise AppError(422, "VALIDATION_FAILED", "This client does not exist.", {"client_id": "unknown"})


async def create(db: AsyncSession, actor: Actor, data: NewProject) -> str:
    await _existing_client(db, data.client_id)
    row = await _open(db, actor, data, data.manager_id, data.client_id, None)
    await db.commit()
    return row.reference


async def convert(db: AsyncSession, actor: Actor, reference: str, data: ConvertInput) -> str:
    """An approved request becomes a project. Both change in one transaction, or neither does."""
    request = await db.scalar(
        select(ServiceRequest).where(ServiceRequest.reference == reference).with_for_update(of=ServiceRequest)
    )
    if request is None:
        raise not_found()
    if request.status != "APPROVED":
        raise AppError(409, "STATUS_REFUSED", "Only an approved request can become a project.")
    expect(request, data.version)
    project = await _open(db, actor, data, data.manager_id, request.client_id, request.id)
    await requests.move(db, request.id, "CONVERTED", actor)
    if reader := await client_user(db, request.client_id):
        # Leads to the project itself.
        await notify(db, [reader], "REQUEST_STATUS", "project", project.id, status="CONVERTED", **about(project))
    await db.commit()
    return project.reference


async def edit(db: AsyncSession, actor: Actor, reference: str, data: ProjectEdit) -> None:
    row = await lock_managed(db, actor, reference)
    expect(row, data.version)
    values = await _values(db, data) | {"client_id": data.client_id}
    if actor.role != "ADMIN":
        # The budget and the client are the administrator's to decide.
        fixed = {name for name in ("budget", "client_id") if name in data.model_fields_set}
        if any(getattr(row, name) != values[name] for name in fixed):
            raise AppError(403, "NOT_ALLOWED", "Only an administrator can change the budget or the client.")
        values = {name: value for name, value in values.items() if name not in ("budget", "client_id")}
    elif data.client_id != row.client_id:
        await _existing_client(db, data.client_id)
        await _free_of_client(db, row)
    before: dict[str, Any] = {}
    after: dict[str, Any] = {}
    for name, value in values.items():
        if (old := getattr(row, name)) != value:
            setattr(row, name, value)
            before[name], after[name] = _plain(old), _plain(value)
    if after:
        shown = {"budget", "start_date", "deadline", "client_id"}
        record(
            db, "project.edited", actor.user_id, ("project", row.id), reference=reference, fields=sorted(after),
            before={k: v for k, v in before.items() if k in shown},
            after={k: v for k, v in after.items() if k in shown},
        )  # fmt: skip
        await db.commit()


def _plain(value: Any) -> Any:
    return str(value) if isinstance(value, Decimal | date) else value


async def _free_of_client(db: AsyncSession, row: Project) -> None:
    """What the current client booked, wrote or rated must not appear to someone else."""
    if row.client_id is None:
        return
    for model in (Reservation, Complaint, Message, Rating):
        if await db.scalar(select(model.id).where(model.project_id == row.id).limit(1)):
            raise AppError(409, "CLIENT_HAS_RECORDS", "The current client already has records on this project.")


async def set_status(db: AsyncSession, actor: Actor, reference: str, status: str, version: int) -> None:
    row = await lock_managed(db, actor, reference)
    expect(row, version)
    if row.status == status:
        return
    if status == "COMPLETED":
        unfinished = await db.scalar(select(func.count()).where(Task.project_id == row.id, Task.status != "COMPLETED"))
        if unfinished:
            raise AppError(409, "TASKS_OPEN", f"{unfinished} tasks of this project are not completed yet.")
    record(
        db, "project.status", actor.user_id, ("project", row.id), reference=reference, before=row.status, after=status
    )
    row.status, row.completed_on = status, await today(db) if status == "COMPLETED" else None
    if reader := await client_user(db, row.client_id):
        await notify(db, [reader], "PROJECT_STATUS", "project", row.id, status=status, **about(row))
    await db.commit()


async def set_progress(
    db: AsyncSession, actor: Actor, reference: str, value: Decimal | None, reason: str | None
) -> None:
    row = await lock_managed(db, actor, reference)
    if value is not None and not reason:
        raise AppError(422, "VALIDATION_FAILED", "Say why the figure is set by hand.", {"reason": "missing"})
    row.progress_override_pct, row.progress_override_reason = value, reason if value is not None else None
    record(
        db, "project.progress_set" if value is not None else "project.progress_released", actor.user_id,
        ("project", row.id), reference=reference, value=_plain(value), reason=reason,
    )  # fmt: skip
    await db.flush()
    await recalculate(db, row.id, actor)
    await db.commit()


async def recalculate(db: AsyncSession, project_id: int, actor: Actor) -> None:
    """Part of the transaction that changed a task, so progress and tasks can never disagree."""
    await db.execute(
        text("SELECT recalculate_progress(:project, :actor)"), {"project": project_id, "actor": actor.user_id}
    )


async def _administered(db: AsyncSession, reference: str, version: int) -> Project:
    row = await db.scalar(select(Project).where(Project.reference == reference).with_for_update())
    if row is None:
        raise not_found()
    expect(row, version)
    return row


async def archive(db: AsyncSession, actor: Actor, reference: str, version: int, away: bool) -> None:
    """Takes a project out of every list, for the client as well. Nothing is lost, and it can come back."""
    row = await _administered(db, reference, version)
    if bool(row.archived_at) == away:
        return
    row.archived_at = now() if away else None
    if away:
        row.is_public = False
    record(
        db, "project.archived" if away else "project.restored", actor.user_id, ("project", row.id), reference=reference
    )
    await db.commit()


async def erase(db: AsyncSession, actor: Actor, reference: str, typed: str, version: int) -> None:
    """For projects made by mistake. Whatever documents work with a client or money is never deleted."""
    row = await _administered(db, reference, version)
    if typed.strip().upper() != reference:
        raise AppError(422, "VALIDATION_FAILED", "The reference does not match.", {"reference": "mismatch"})
    if row.archived_at is None:
        raise AppError(409, "ARCHIVE_FIRST", "Archive the project before deleting it.")
    kept = [
        name
        for name, model in (
            ("messages", Message), ("appointments", Reservation), ("remarks", Complaint), ("costs", CostEntry),
            ("notes", InternalNote), ("rating", Rating),
        )
        if await db.scalar(select(model.id).where(model.project_id == row.id).limit(1))
    ]  # fmt: skip
    tasks = select(Task.id).where(Task.project_id == row.id)
    if await db.scalar(
        select(Document.id).where(or_(Document.project_id == row.id, Document.task_id.in_(tasks))).limit(1)
    ):
        kept.append("documents")
    if row.source_request_id:
        kept.append("request")
    if kept:
        raise AppError(409, "PROJECT_HAS_RECORDS", f"This project must be kept. It has: {', '.join(kept)}.")
    files = await files_of(db, row.id)
    await db.execute(text("DELETE FROM building_models WHERE project_id = :id"), {"id": row.id})
    for model in (Task, Milestone):
        await db.execute(delete(model).where(model.project_id == row.id))
    record(db, "project.deleted", actor.user_id, ("project", row.id), reference=reference, title=row.title)
    await db.delete(row)
    await db.commit()
    for key in files:
        storage.remove(key)
