"""Requests as the team works on them: reading, deciding and giving them to a manager."""

from typing import Any

from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.changes import expect
from app.core.db import fetch_page
from app.core.errors import AppError, not_found
from app.core.paging import Page, PageQuery, like, ordered
from app.modules.audit.service import record
from app.modules.auth.actor import Actor
from app.modules.conversations.subjects import requests_open_to
from app.modules.documents import staff as documents
from app.modules.notifications.service import notify
from app.modules.projects.models import Project
from app.modules.quotations.service import QUOTABLE
from app.modules.quotations.service import of_request as quotations_of
from app.modules.requests.models import RequestStatusChange, Service, ServiceRequest
from app.modules.requests.schemas import DecisionInput, ServiceName, StaffRequest, StaffRequestDetail, StaffStep
from app.modules.requests.service import OPEN, move
from app.modules.users.models import Client, User
from app.modules.users.people import MANAGERS, employee_user, name_of, working

MANAGER_NAME = name_of(ServiceRequest.manager_id)


def actions(actor: Actor, status: str) -> list[str]:
    """What this person can do now. The routes check the same rules again."""
    admin, found = actor.role == "ADMIN", []
    if status in ("NEW", "INFO_REQUESTED"):
        found.append("review")
    if status in ("NEW", "UNDER_REVIEW"):
        found.append("ask")
    if status in QUOTABLE:
        found.append("quote")
        if admin:
            found.append("assign")
    if admin and status in OPEN:
        found.append("approve")
    if admin and status in (*OPEN, "APPROVED"):
        found.append("reject")
    if admin and status == "APPROVED":
        found.append("convert")
    return found


def _row(r: ServiceRequest, company: str | None, manager: str | None) -> dict[str, Any]:
    plain = ("reference", "contact_name", "location", "status", "estimated_budget", "is_demonstration", "created_at")
    return {name: getattr(r, name) for name in plain} | {
        "service": ServiceName.model_validate(r.service, from_attributes=True),
        "company_name": company,
        "has_account": r.client_id is not None,
        "manager_name": manager,
    }


def _query(actor: Actor) -> Any:
    return (
        select(ServiceRequest, Client.company_name, MANAGER_NAME)
        .join(Service, Service.id == ServiceRequest.service_id)
        .outerjoin(Client, Client.id == ServiceRequest.client_id)
        .where(requests_open_to(actor))
    )


async def list_all(
    db: AsyncSession, actor: Actor, paging: PageQuery, q: str, status: list[str], service: str | None,
    unassigned: bool, sort: str,
) -> Page[StaffRequest]:  # fmt: skip
    query = _query(actor)
    if q:
        term = like(q)
        query = query.where(
            or_(
                ServiceRequest.reference.ilike(term),
                ServiceRequest.contact_name.ilike(term),
                ServiceRequest.contact_email.ilike(term),
                ServiceRequest.location.ilike(term),
                ServiceRequest.description.ilike(term),
                Client.company_name.ilike(term),
            )
        )
    if status:
        query = query.where(ServiceRequest.status.in_(status))
    if service:
        query = query.where(Service.code == service)
    if unassigned:
        query = query.where(ServiceRequest.manager_id.is_(None), ServiceRequest.status.in_(QUOTABLE))
    columns = {
        "created_at": ServiceRequest.created_at, "contact_name": ServiceRequest.contact_name,
        "estimated_budget": ServiceRequest.estimated_budget, "location": ServiceRequest.location,
        "status": ServiceRequest.status,
    }  # fmt: skip
    rows, total = await fetch_page(db, ordered(query, sort, columns, ServiceRequest.id), paging.page, paging.size)
    return Page(items=[StaffRequest(**_row(*r)) for r in rows], page=paging.page, page_size=paging.size, total=total)


async def get(db: AsyncSession, actor: Actor, reference: str) -> StaffRequestDetail:
    row = (await db.execute(_query(actor).where(ServiceRequest.reference == reference))).one_or_none()
    if row is None:
        raise not_found()
    r: ServiceRequest = row[0]
    steps = await db.execute(
        select(RequestStatusChange, User.full_name)
        .outerjoin(User, User.id == RequestStatusChange.changed_by)
        .where(RequestStatusChange.request_id == r.id)
        .order_by(RequestStatusChange.id)
    )
    plain = ("client_id", "contact_email", "contact_phone", "construction_type", "description", "manager_id", "version",
             "additional_requirements", "desired_start", "preferred_appointment")  # fmt: skip
    return StaffRequestDetail(
        **_row(*row),
        **{name: getattr(r, name) for name in plain},
        project_reference=await db.scalar(select(Project.reference).where(Project.source_request_id == r.id)),
        history=[
            StaffStep(status=s.to_status, message=s.message_to_client, created_at=s.created_at, changed_by=by)
            for s, by in steps
        ],
        documents=await documents.of(db, actor, request_id=r.id),
        quotations=await quotations_of(db, actor, r.id),
        actions=actions(actor, r.status),
    )


async def _locked(db: AsyncSession, reference: str) -> ServiceRequest:
    row = await db.scalar(
        select(ServiceRequest).where(ServiceRequest.reference == reference).with_for_update(of=ServiceRequest)
    )
    if row is None:
        raise not_found()
    return row


async def decide(db: AsyncSession, actor: Actor, reference: str, status: str, data: DecisionInput) -> None:
    r = await _locked(db, reference)
    if {"APPROVED": "approve", "REJECTED": "reject"}[status] not in actions(actor, r.status):
        raise AppError(409, "STATUS_REFUSED", "The request cannot take this step from its current status.")
    expect(r, data.version)
    if status == "REJECTED" and not data.message:
        raise AppError(422, "VALIDATION_FAILED", "Tell the client why.", {"message": "missing"})
    await move(db, r.id, status, actor, data.message)
    client = await db.scalar(select(Client.user_id).where(Client.id == r.client_id)) if r.client_id else None
    if client:
        await notify(
            db, [client], "REQUEST_STATUS", "request", r.id, reference=r.reference, title=r.location, status=status
        )
    await db.commit()


async def assign(db: AsyncSession, actor: Actor, reference: str, employee_id: int | None) -> None:
    r = await _locked(db, reference)
    if "assign" not in actions(actor, r.status):
        raise AppError(409, "STATUS_REFUSED", "The request cannot take this step from its current status.")
    if r.manager_id == employee_id:
        return
    if employee_id:
        manager = await working(db, employee_id, "employee_id", *MANAGERS)
        if manager.id != actor.user_id:
            await notify(db, [manager.id], "REQUEST_ASSIGNED", "request", r.id, reference=r.reference, title=r.location)
    record(
        db, "request.assigned", actor.user_id, ("request", r.id), reference=reference,
        before=await employee_user(db, r.manager_id), after=await employee_user(db, employee_id),
    )  # fmt: skip
    r.manager_id = employee_id
    await db.commit()
