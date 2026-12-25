from datetime import datetime, time, timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.clock import company_zone, now
from app.core.errors import AppError, not_found
from app.core.rate_limit import limit
from app.modules.audit.service import record
from app.modules.auth.actor import Actor
from app.modules.conversations.subjects import requests_open_to
from app.modules.documents import service as documents
from app.modules.notifications.service import administrators, notify
from app.modules.projects.models import Project
from app.modules.projects.policy import visible_to
from app.modules.quotations import service as quotations
from app.modules.requests.models import RequestStatusChange, Service, ServiceRequest
from app.modules.requests.schemas import (
    ClientRequest,
    ClientRequestDetail,
    RequestInput,
    RequestReviewInput,
    StatusStep,
    VisitorRequestInput,
)
from app.modules.users.models import Client, User
from app.worker.queue import enqueue

OPEN = ("NEW", "UNDER_REVIEW", "INFO_REQUESTED")


def _common(r: ServiceRequest) -> dict[str, object]:
    return {
        "reference": r.reference,
        "service_code": r.service.code,
        "location": r.location,
        "status": r.status,
        "created_at": r.created_at,
    }


async def _create(
    db: AsyncSession, data: RequestInput, email: str, client_id: int | None, user_id: int | None, ip: str | None = None
) -> ServiceRequest:
    zone = await company_zone(db)
    today = now().astimezone(zone).date()
    problems = {
        name: "in_the_past" for name in ("desired_start", "preferred_date") if (d := getattr(data, name)) and d < today
    }
    service = await db.scalar(select(Service).where(Service.code == data.service, Service.is_active))
    if service is None:
        problems["service"] = "unknown"
    if problems or service is None:
        raise AppError(422, "VALIDATION_FAILED", "Some values are missing or not valid.", problems)
    preferred = data.preferred_date and datetime.combine(data.preferred_date, data.preferred_time or time(9), zone)
    row = ServiceRequest(
        client_id=client_id,
        service_id=service.id,
        contact_email=email,
        preferred_appointment=preferred,
        **data.model_dump(exclude={"service", "preferred_date", "preferred_time", "contact_email", "language"}),
    )
    db.add(row)
    await db.flush()
    await db.refresh(row, ["reference", "created_at", "service"])
    db.add(RequestStatusChange(request_id=row.id, to_status="NEW", changed_by=user_id))
    record(db, "request.created", user_id, ("request", row.id), ip)
    await notify(
        db, await administrators(db), "NEW_REQUEST", "request", row.id,
        reference=row.reference, title=row.location, name=row.contact_name,
    )  # fmt: skip
    return row


async def create_for_client(db: AsyncSession, actor: Actor, data: RequestInput) -> str:
    await limit("request", str(actor.user_id), 10, timedelta(hours=1))
    user = await db.get_one(User, actor.user_id)
    row = await _create(db, data, user.email, actor.client_id, actor.user_id)
    await notify(
        db, [actor.user_id], "REQUEST_RECEIVED", "request", row.id, reference=row.reference, title=row.location
    )
    await db.commit()
    return row.reference


async def create_for_visitor(db: AsyncSession, data: VisitorRequestInput, ip: str) -> str:
    """Kept without a client until the person confirms an account with the same address."""
    from app.worker.tasks import visitor_receipt

    await limit("visitor-form-ip", ip, 10, timedelta(hours=1))
    await limit("visitor-form", data.contact_email, 5, timedelta(days=1))
    row = await _create(db, data, data.contact_email, None, None, ip)
    await enqueue(db, visitor_receipt, request_id=row.id, language=data.language)
    await db.commit()
    return row.reference


async def list_for_client(db: AsyncSession, actor: Actor) -> list[ClientRequest]:
    rows = await db.execute(
        select(ServiceRequest, await quotations.waiting(db))
        .where(ServiceRequest.client_id == actor.client_id)
        .order_by(ServiceRequest.created_at.desc(), ServiceRequest.id.desc())
    )
    return [ClientRequest(**_common(r), quotation_waiting=waiting) for r, waiting in rows]


async def _own(db: AsyncSession, actor: Actor, reference: str, lock: bool = False) -> ServiceRequest:
    query = select(ServiceRequest).where(
        ServiceRequest.reference == reference, ServiceRequest.client_id == actor.client_id
    )
    row = await db.scalar(query.with_for_update(of=ServiceRequest) if lock else query)
    if row is None:
        raise not_found()
    return row


async def get_for_client(db: AsyncSession, actor: Actor, reference: str) -> ClientRequestDetail:
    r = await _own(db, actor, reference)
    steps = await db.scalars(
        select(RequestStatusChange).where(RequestStatusChange.request_id == r.id).order_by(RequestStatusChange.id)
    )
    plain = ("contact_name", "contact_phone", "construction_type", "description", "additional_requirements",
             "estimated_budget", "desired_start", "preferred_appointment")  # fmt: skip
    return ClientRequestDetail(
        **_common(r),
        **{name: getattr(r, name) for name in plain},
        history=[StatusStep(status=s.to_status, message=s.message_to_client, created_at=s.created_at) for s in steps],
        project_reference=await db.scalar(
            select(Project.reference).where(Project.source_request_id == r.id, visible_to(actor))
        ),
        documents=await documents.released(db, request_id=r.id),
        quotations=await quotations.for_client(db, r.id),
    )


async def attachable(db: AsyncSession, actor: Actor, reference: str) -> int:
    r = await _own(db, actor, reference)
    if r.status not in OPEN:
        raise AppError(409, "REQUEST_DECIDED", "Files can only be added while we review the request.")
    return r.id


async def move(db: AsyncSession, key: int, status: str, actor: Actor, message: str | None = None) -> None:
    """Changes the status and its history. The caller commits."""
    row = await db.scalar(select(ServiceRequest).where(ServiceRequest.id == key).with_for_update(of=ServiceRequest))
    assert row is not None
    db.add(
        RequestStatusChange(
            request_id=key,
            from_status=row.status,
            to_status=status,
            message_to_client=message,
            changed_by=actor.user_id,
        )
    )
    record(db, "request.status", actor.user_id, ("request", key), before=row.status, after=status)
    row.status = status


async def withdraw(db: AsyncSession, actor: Actor, reference: str) -> None:
    r = await _own(db, actor, reference, lock=True)
    if r.status not in OPEN:
        raise AppError(409, "REQUEST_DECIDED", "This request has already been decided.")
    await move(db, r.id, "CANCELLED", actor)
    await notify(
        db, await administrators(db), "REQUEST_WITHDRAWN", "request", r.id, reference=r.reference, title=r.location
    )
    await db.commit()


async def review(db: AsyncSession, actor: Actor, reference: str, data: RequestReviewInput) -> None:
    r = await db.scalar(
        select(ServiceRequest)
        .where(ServiceRequest.reference == reference, requests_open_to(actor))
        .with_for_update(of=ServiceRequest)
    )
    if r is None:
        raise not_found()
    if r.status not in OPEN or r.status == data.status:
        raise AppError(409, "STATUS_REFUSED", "The request cannot take this step from its current status.")
    if data.status == "INFO_REQUESTED" and not data.message:
        raise AppError(422, "VALIDATION_FAILED", "Say what information is needed.", {"message": "missing"})
    await move(db, r.id, data.status, actor, data.message)
    client = await db.scalar(select(Client.user_id).where(Client.id == r.client_id)) if r.client_id else None
    if client:
        await notify(
            db, [client], "REQUEST_STATUS", "request", r.id,
            reference=r.reference, title=r.location, status=data.status,
        )  # fmt: skip
    await db.commit()
