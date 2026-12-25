"""Conversations, the action log and reports, for whoever may read them."""

from collections import defaultdict
from datetime import datetime, timedelta
from typing import Any

from sqlalchemy import ColumnElement, func, or_, select, true, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.core.clock import company_zone, now
from app.core.config import get_settings
from app.core.db import fetch_page
from app.core.errors import AppError, not_found
from app.core.paging import Page, PageQuery
from app.core.rate_limit import limit
from app.modules.assistant import claude
from app.modules.assistant.actions import CONFIRMATION_TIME
from app.modules.assistant.agents import agents_for
from app.modules.assistant.models import AiAction, AiApproval, AiConversation, AiMessage, AiReport
from app.modules.assistant.schemas import Action, Assistant, Conversation, ConversationRow, Report, ReportRow, Turn
from app.modules.auth.actor import Actor
from app.modules.projects.models import Project
from app.modules.projects.policy import managed_by
from app.modules.requests.models import ServiceRequest
from app.modules.users.models import User

QUESTIONS_PER_HOUR = 30
# A conversation this long costs more than it helps. A new one starts fresh.
LONGEST = 150_000
# How long one answer may take. After that the conversation is free again, even if something crashed.
ANSWER_TIME = timedelta(minutes=4)

Decider = aliased(User)


async def language_of(db: AsyncSession, actor: Actor) -> str:
    return await db.scalar(select(User.language).where(User.id == actor.user_id)) or "en"


def overview(actor: Actor) -> Assistant:
    return Assistant(configured=claude.configured(), agents=agents_for(actor))  # type: ignore[arg-type]


def _action(row: AiAction, by: str, approval: AiApproval | None, decided_by: str | None) -> Action:
    code, _, message = (row.error or "").partition(": ")
    expires = approval.expires_at if approval else None
    if row.outcome == "AWAITING_CONFIRMATION":
        expires = row.created_at + CONFIRMATION_TIME
    return Action(
        id=row.id, agent=row.agent, tool=row.tool, risk=row.risk, outcome=row.outcome, summary=row.summary,  # type: ignore[arg-type]
        result=row.result, error_code=code or None, error=message or None, by=by, decided_by=decided_by,  # type: ignore[arg-type]
        approval_id=approval.id if approval else None, decided_at=row.decided_at, expires_at=expires,
        conversation_id=row.conversation_id, created_at=row.created_at,
    )  # fmt: skip


def _actions() -> Any:
    return (
        select(AiAction, User.full_name, AiApproval, Decider.full_name)
        .join(User, User.id == AiAction.acting_user_id)
        .outerjoin(AiApproval, AiApproval.action_id == AiAction.id)
        .outerjoin(Decider, Decider.id == AiApproval.decided_by)
    )


def _logged_for(actor: Actor) -> ColumnElement[bool]:
    return true() if actor.role == "ADMIN" else AiAction.acting_user_id == actor.user_id


async def action(db: AsyncSession, actor: Actor, key: int) -> Action:
    row = (
        await db.execute(
            _actions().where(AiAction.id == key, _logged_for(actor)).execution_options(populate_existing=True)
        )
    ).one_or_none()
    if row is None:
        raise not_found()
    return _action(*row)


async def list_actions(
    db: AsyncSession, actor: Actor, paging: PageQuery, waiting: bool, risk: list[str], outcome: list[str]
) -> Page[Action]:
    query = _actions().where(_logged_for(actor))
    if waiting:
        query = query.where(AiAction.outcome == "AWAITING_APPROVAL", AiApproval.expires_at > now())
    if risk:
        query = query.where(AiAction.risk.in_(risk))
    if outcome:
        query = query.where(AiAction.outcome.in_(outcome))
    # What waits longest is decided first; the log starts with the latest.
    query = query.order_by(AiAction.id if waiting else AiAction.id.desc())
    rows, total = await fetch_page(db, query, paging.page, paging.size)
    return Page(items=[_action(*r) for r in rows], page=paging.page, page_size=paging.size, total=total)


async def own(db: AsyncSession, actor: Actor, key: int) -> AiConversation:
    row = await db.scalar(
        select(AiConversation).where(
            AiConversation.id == key,
            AiConversation.user_id == actor.user_id,
            AiConversation.agent.in_(agents_for(actor)),
        )
    )
    if row is None:
        raise not_found()
    return row


async def start(db: AsyncSession, actor: Actor, agent: str) -> int:
    if agent not in agents_for(actor):
        raise AppError(403, "NOT_ALLOWED", "Your account does not have access to this.")
    row = AiConversation(user_id=actor.user_id, agent=agent)
    db.add(row)
    await db.commit()
    return row.id


async def list_conversations(db: AsyncSession, actor: Actor) -> list[ConversationRow]:
    rows = await db.scalars(
        select(AiConversation)
        .where(
            AiConversation.user_id == actor.user_id,
            AiConversation.agent.in_(agents_for(actor)),
            AiConversation.title.is_not(None),
        )
        .order_by(AiConversation.updated_at.desc(), AiConversation.id.desc())
        .limit(50)
    )
    return [ConversationRow.model_validate(r, from_attributes=True) for r in rows]


async def messages_of(db: AsyncSession, key: int) -> list[AiMessage]:
    return list(await db.scalars(select(AiMessage).where(AiMessage.conversation_id == key).order_by(AiMessage.id)))


async def read(db: AsyncSession, actor: Actor, key: int) -> Conversation:
    row = await own(db, actor, key)
    steps: dict[str, Action] = {}
    for found in await db.execute(_actions().where(AiAction.conversation_id == key)):
        steps[found[0].tool_use_id or ""] = _action(*found)
    turns = []
    for m in await messages_of(db, key):
        texts = [b["text"] for b in m.content if b["type"] == "text"]
        asked = [b["id"] for b in m.content if b["type"] == "tool_use"]
        # The first text of a question is the context the application adds.
        text = "".join(texts) if m.role == "assistant" else "".join(texts[1:])
        actions = [steps[k] for k in asked if k in steps]
        if text or actions or m.problem:
            turns.append(
                Turn(id=m.id, role=m.role, text=text, actions=actions, problem=m.problem, created_at=m.created_at)  # type: ignore[arg-type]
            )
    head = ConversationRow.model_validate(row, from_attributes=True)
    return Conversation(**head.model_dump(), busy=bool(row.busy_until and row.busy_until > now()), turns=turns)


async def _spent_today(db: AsyncSession) -> tuple[dict[int, int], int]:
    zone = await company_zone(db)
    midnight = datetime.combine(now().astimezone(zone).date(), datetime.min.time(), zone)
    rows = await db.execute(
        select(
            AiConversation.user_id,
            func.sum(
                func.coalesce(AiMessage.input_tokens, 0)
                - func.coalesce(AiMessage.cached_tokens, 0)
                + func.coalesce(AiMessage.output_tokens, 0)
            ),
        )
        .join(AiConversation, AiConversation.id == AiMessage.conversation_id)
        .where(AiMessage.role == "assistant", AiMessage.created_at >= midnight)
        .group_by(AiConversation.user_id)
    )
    spent = defaultdict(int, {user: int(tokens or 0) for user, tokens in rows})
    return spent, sum(spent.values())


async def claim(db: AsyncSession, actor: Actor, key: int) -> AiConversation:
    """Checks every limit, then takes the conversation for one answer."""
    if not claude.configured():
        raise AppError(503, "AI_NOT_CONFIGURED", "The assistant is not set up yet.")
    row = await own(db, actor, key)
    await limit("assistant", str(actor.user_id), QUESTIONS_PER_HOUR, timedelta(hours=1))
    settings = get_settings()
    spent, everyone = await _spent_today(db)
    if spent[actor.user_id] >= settings.assistant_daily_tokens or everyone >= settings.assistant_daily_tokens_all:
        raise AppError(429, "AI_LIMIT", "The assistant has reached its limit for today.")
    last = await db.scalar(
        select(AiMessage.input_tokens)
        .where(AiMessage.conversation_id == key, AiMessage.input_tokens.is_not(None))
        .order_by(AiMessage.id.desc())
        .limit(1)
    )
    if (last or 0) >= LONGEST:
        raise AppError(409, "AI_CONVERSATION_FULL", "This conversation is too long. Please start a new one.")
    taken = await db.execute(
        update(AiConversation)
        .where(AiConversation.id == key, or_(AiConversation.busy_until.is_(None), AiConversation.busy_until <= now()))
        .values(busy_until=now() + ANSWER_TIME)
        .returning(AiConversation.id)
    )
    if taken.scalar() is None:
        raise AppError(409, "AI_ANSWERING", "The assistant is still answering in this conversation.")
    return row


def _reports(actor: Actor) -> Any:
    """Administrators read all of them, a manager their own and those about projects they run."""
    query = (
        select(AiReport, Project.reference, ServiceRequest.reference, User.full_name)
        .join(User, User.id == AiReport.created_by)
        .outerjoin(Project, Project.id == AiReport.project_id)
        .outerjoin(ServiceRequest, ServiceRequest.id == AiReport.request_id)
    )
    if actor.role == "ADMIN":
        return query
    return query.where(or_(AiReport.created_by == actor.user_id, managed_by(actor)))


def _report(row: Any) -> dict[str, Any]:
    report, project, request, by = row
    plain = ("id", "kind", "title", "period_start", "period_end", "created_at")
    return {name: getattr(report, name) for name in plain} | {
        "project_reference": project, "request_reference": request, "created_by": by,
    }  # fmt: skip


async def list_reports(db: AsyncSession, actor: Actor, paging: PageQuery, kind: str | None) -> Page[ReportRow]:
    query = _reports(actor).order_by(AiReport.id.desc())
    if kind:
        query = query.where(AiReport.kind == kind)
    rows, total = await fetch_page(db, query, paging.page, paging.size)
    return Page(items=[ReportRow(**_report(r)) for r in rows], page=paging.page, page_size=paging.size, total=total)


async def report(db: AsyncSession, actor: Actor, key: int) -> Report:
    row = (await db.execute(_reports(actor).where(AiReport.id == key))).one_or_none()
    if row is None:
        raise not_found()
    return Report(**_report(row), commentary=row[0].commentary, **row[0].figures)
