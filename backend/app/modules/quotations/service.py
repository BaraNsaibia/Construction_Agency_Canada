"""Quotations for requests. A draft can change; once issued, a quotation is fixed and only the client answers it."""

from collections.abc import Sequence
from decimal import ROUND_HALF_UP, Decimal
from typing import Any

from sqlalchemy import ColumnElement, delete, func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.core.changes import expect
from app.core.clock import now, today
from app.core.db import fetch_page
from app.core.errors import AppError, not_found
from app.core.paging import Page, PageQuery, like, ordered
from app.modules.audit.service import record
from app.modules.auth.actor import Actor
from app.modules.conversations.subjects import requests_open_to, staff_for
from app.modules.notifications.service import notify
from app.modules.quotations.models import CostItem, Quotation, QuotationLine
from app.modules.quotations.schemas import (
    ClientQuotation,
    Line,
    LineInput,
    QuotationInput,
    StaffLine,
    StaffQuotation,
    StaffQuotationDetail,
)
from app.modules.requests.models import ServiceRequest
from app.modules.users.models import Client, User

QUOTABLE = ("NEW", "UNDER_REVIEW", "INFO_REQUESTED", "APPROVED")
SUBTOTAL = (
    select(func.coalesce(func.sum(QuotationLine.total), 0))
    .where(QuotationLine.quotation_id == Quotation.id)
    .correlate(Quotation)
    .scalar_subquery()
)
CENT = Decimal("0.01")


def amounts(subtotal: Decimal, rate: Decimal) -> dict[str, Decimal]:
    """The tax is rounded once, on the subtotal."""
    tax = (subtotal * rate).quantize(CENT, ROUND_HALF_UP)
    return {"subtotal": subtotal, "tax": tax, "total": subtotal + tax}


async def _lines(db: AsyncSession, key: int) -> Sequence[Any]:
    return (
        await db.execute(
            select(QuotationLine, CostItem.code)
            .outerjoin(CostItem, CostItem.id == QuotationLine.cost_item_id)
            .where(QuotationLine.quotation_id == key)
            .order_by(QuotationLine.position)
        )
    ).all()


def _line(row: QuotationLine) -> dict[str, Any]:
    return {name: getattr(row, name) for name in Line.model_fields}


def _summary(q: Quotation, r: ServiceRequest, subtotal: Decimal) -> dict[str, Any]:
    plain = ("reference", "status", "is_preliminary", "valid_until", "created_at", "issued_at")
    return {name: getattr(q, name) for name in plain} | {
        "request_reference": r.reference,
        "location": r.location,
        "contact_name": r.contact_name,
        "has_account": r.client_id is not None,
        "total": amounts(subtotal, q.tax_rate)["total"],
    }


def _query(actor: Actor) -> Any:
    return (
        select(Quotation, ServiceRequest, SUBTOTAL)
        .join(ServiceRequest, ServiceRequest.id == Quotation.request_id)
        .where(requests_open_to(actor))
    )


async def list_for_staff(
    db: AsyncSession, actor: Actor, paging: PageQuery, q: str, status: str | None, sort: str
) -> Page[StaffQuotation]:
    query = _query(actor)
    if q:
        term = like(q)
        query = query.where(
            or_(
                Quotation.reference.ilike(term),
                ServiceRequest.reference.ilike(term),
                ServiceRequest.location.ilike(term),
                ServiceRequest.contact_name.ilike(term),
            )
        )
    if status:
        query = query.where(Quotation.status == status)
    columns = {"created_at": Quotation.created_at, "valid_until": Quotation.valid_until, "total": SUBTOTAL}
    rows, total = await fetch_page(db, ordered(query, sort, columns, Quotation.id), paging.page, paging.size)
    items = [StaffQuotation(**_summary(*row)) for row in rows]
    return Page(items=items, page=paging.page, page_size=paging.size, total=total)


async def of_request(db: AsyncSession, actor: Actor, request_id: int) -> list[StaffQuotation]:
    rows = await db.execute(_query(actor).where(Quotation.request_id == request_id).order_by(Quotation.id.desc()))
    return [StaffQuotation(**_summary(*row)) for row in rows]


async def get(db: AsyncSession, actor: Actor, reference: str) -> StaffQuotationDetail:
    author, issuer = aliased(User), aliased(User)
    row = (
        await db.execute(
            _query(actor)
            .add_columns(author.full_name, issuer.full_name)
            .join(author, author.id == Quotation.created_by)
            .outerjoin(issuer, issuer.id == Quotation.issued_by)
            .where(Quotation.reference == reference)
        )
    ).one_or_none()
    if row is None:
        raise not_found()
    q, request, subtotal, created_by, issued_by = row
    draft = q.status == "DRAFT" and request.status in QUOTABLE
    return StaffQuotationDetail(
        **_summary(q, request, subtotal) | amounts(subtotal, q.tax_rate),
        notes=q.notes,
        tax_rate=q.tax_rate,
        lines=[StaffLine(**_line(line), cost_item=code) for line, code in await _lines(db, q.id)],
        created_by=created_by,
        issued_by=issued_by,
        answered_at=q.answered_at,
        version=q.version,
        can_edit=draft,
        can_issue=draft and actor.role == "ADMIN" and request.client_id is not None,
    )


async def _write_lines(db: AsyncSession, key: int, lines: list[LineInput]) -> None:
    codes = {line.cost_item for line in lines if line.cost_item}
    found = await db.execute(select(CostItem.code, CostItem.id).where(CostItem.code.in_(codes)))
    ids = {code: item for code, item in found}
    if unknown := codes - ids.keys():
        raise AppError(422, "VALIDATION_FAILED", f"Unknown price reference: {min(unknown)}.", {"lines": "unknown"})
    await db.execute(delete(QuotationLine).where(QuotationLine.quotation_id == key))
    for position, line in enumerate(lines):
        db.add(
            QuotationLine(
                quotation_id=key,
                position=position,
                cost_item_id=ids.get(line.cost_item or ""),
                **line.model_dump(exclude={"cost_item"}),
            )
        )


async def create(db: AsyncSession, actor: Actor, request_reference: str, data: QuotationInput) -> str:
    request = await db.scalar(
        select(ServiceRequest).where(ServiceRequest.reference == request_reference, requests_open_to(actor))
    )
    if request is None:
        raise not_found()
    if request.status not in QUOTABLE:
        raise AppError(409, "REQUEST_DECIDED", "This request can no longer receive a quotation.")
    row = Quotation(request_id=request.id, created_by=actor.user_id, **data.model_dump(exclude={"lines"}))
    db.add(row)
    await db.flush()
    await _write_lines(db, row.id, data.lines)
    await db.refresh(row, ["reference"])
    record(db, "quotation.drafted", actor.user_id, ("quotation", row.id), reference=row.reference)
    await db.commit()
    return row.reference


async def _draft(db: AsyncSession, actor: Actor, reference: str, version: int) -> tuple[Quotation, ServiceRequest]:
    row = (
        await db.execute(
            select(Quotation, ServiceRequest)
            .join(ServiceRequest, ServiceRequest.id == Quotation.request_id)
            .where(Quotation.reference == reference, requests_open_to(actor))
            .with_for_update(of=Quotation)
        )
    ).one_or_none()
    if row is None:
        raise not_found()
    quotation, request = row
    if quotation.status != "DRAFT":
        raise AppError(409, "QUOTATION_ISSUED", "An issued quotation cannot be changed. Make a new one instead.")
    expect(quotation, version)
    return quotation, request


async def edit(db: AsyncSession, actor: Actor, reference: str, data: QuotationInput, version: int) -> None:
    quotation, _ = await _draft(db, actor, reference, version)
    values = data.model_dump(exclude={"lines", "version"})
    # Written even when only the lines changed, so the version always moves.
    await db.execute(update(Quotation).where(Quotation.id == quotation.id).values(**values))
    await _write_lines(db, quotation.id, data.lines)
    record(db, "quotation.edited", actor.user_id, ("quotation", quotation.id), reference=reference)
    await db.commit()


async def remove(db: AsyncSession, actor: Actor, reference: str, version: int) -> None:
    quotation, _ = await _draft(db, actor, reference, version)
    await db.delete(quotation)
    record(db, "quotation.deleted", actor.user_id, ("quotation", quotation.id), reference=reference)
    await db.commit()


async def issue(db: AsyncSession, actor: Actor, reference: str, version: int) -> None:
    """Sends the quotation to the client. From here on it cannot change."""
    quotation, request = await _draft(db, actor, reference, version)
    reader = await db.scalar(select(Client.user_id).where(Client.id == request.client_id))
    if reader is None:
        raise AppError(409, "NO_CLIENT_ACCOUNT", "This client has no account yet, so they could not read this.")
    if request.status not in QUOTABLE:
        raise AppError(409, "REQUEST_DECIDED", "This request can no longer receive a quotation.")
    if not await db.scalar(select(func.count()).where(QuotationLine.quotation_id == quotation.id)):
        raise AppError(422, "VALIDATION_FAILED", "Add at least one line.", {"lines": "missing"})
    if quotation.valid_until is None or quotation.valid_until < await today(db):
        raise AppError(422, "VALIDATION_FAILED", "Choose until when it is valid.", {"valid_until": "in_the_past"})
    quotation.status, quotation.issued_by, quotation.issued_at = "ISSUED", actor.user_id, now()
    record(db, "quotation.issued", actor.user_id, ("quotation", quotation.id), reference=reference)
    await notify(
        db, [reader], "QUOTATION_ISSUED", "request", request.id, reference=request.reference, title=request.location
    )
    await db.commit()


def _can_answer(q: Quotation, day: Any) -> bool:
    return q.status == "ISSUED" and not q.is_preliminary and q.valid_until is not None and q.valid_until >= day


async def waiting(db: AsyncSession) -> ColumnElement[bool]:
    """For a query on requests: whether one of its quotations can still be accepted. The same rule as above."""
    return (
        select(Quotation.id)
        .where(
            Quotation.request_id == ServiceRequest.id,
            Quotation.status == "ISSUED",
            ~Quotation.is_preliminary,
            Quotation.valid_until >= await today(db),
        )
        .exists()
    )


async def for_client(db: AsyncSession, request_id: int) -> list[ClientQuotation]:
    """Everything but drafts. The caller has already checked that the request belongs to the person."""
    day = await today(db)
    rows = await db.execute(
        select(Quotation, SUBTOTAL)
        .where(Quotation.request_id == request_id, Quotation.status != "DRAFT")
        .order_by(Quotation.issued_at.desc())
    )
    return [
        ClientQuotation(
            **{
                name: getattr(q, name)
                for name in (
                    "reference", "status", "is_preliminary", "notes", "valid_until", "issued_at", "answered_at",
                    "tax_rate",
                )
            },
            **amounts(subtotal, q.tax_rate),
            lines=[Line(**_line(line)) for line, _ in await _lines(db, q.id)],
            can_answer=_can_answer(q, day),
        )
        for q, subtotal in rows.all()
    ]  # fmt: skip


def _own(actor: Actor) -> ColumnElement[bool]:
    return ServiceRequest.client_id == actor.client_id


async def answer(db: AsyncSession, actor: Actor, reference: str, accept: bool) -> None:
    row = (
        await db.execute(
            select(Quotation, ServiceRequest)
            .join(ServiceRequest, ServiceRequest.id == Quotation.request_id)
            .where(Quotation.reference == reference, Quotation.status != "DRAFT", _own(actor))
            .with_for_update(of=Quotation)
        )
    ).one_or_none()
    if row is None:
        raise not_found()
    quotation, request = row
    if not _can_answer(quotation, await today(db)):
        raise AppError(409, "QUOTATION_CLOSED", "This quotation can no longer be accepted or declined.")
    quotation.status, quotation.answered_at = "ACCEPTED" if accept else "DECLINED", now()
    record(db, f"quotation.{quotation.status.lower()}", actor.user_id, ("quotation", quotation.id), reference=reference)
    await notify(
        db, await staff_for(db, "request", request.id), f"QUOTATION_{quotation.status}", "request", request.id,  # type: ignore[arg-type]
        reference=request.reference, title=request.location,
    )  # fmt: skip
    await db.commit()
