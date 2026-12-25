"""Carries out what an assistant asks for, and writes down what really happened.

A change and its line in the log are saved together, by the same commit of the same service the buttons use."""

import json
import logging
from collections.abc import Awaitable, Callable
from datetime import timedelta
from time import perf_counter
from typing import Any

from pydantic import ValidationError
from sqlalchemy import func, select, text, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.clock import now
from app.core.errors import AppError, not_found
from app.modules.assistant.agents import tools_for
from app.modules.assistant.models import AiAction, AiApproval
from app.modules.assistant.toolkit import Context, Preview, Result, Tool, plain, registry
from app.modules.audit.service import record
from app.modules.auth.actor import Actor
from app.modules.notifications.service import administrators, notify
from app.modules.users.models import User

log = logging.getLogger("corbel.assistant")
APPROVAL_TIME = timedelta(days=3)
CONFIRMATION_TIME = timedelta(hours=1)
WAITING = {
    "AWAITING_APPROVAL": "Not done. An administrator has to approve it first, on the AI actions page.",
    "AWAITING_CONFIRMATION": "Not sent. The client sees a summary with a button and has to send it themselves.",
}


def _problem(e: Exception) -> str:
    """CODE: message. The code is what the screen translates."""
    if isinstance(e, ValidationError):
        # Which field and what is wrong with it, but not the value.
        wrong = "; ".join(f"{'.'.join(str(p) for p in i['loc']) or 'input'}: {i['msg']}" for i in e.errors()[:8])
        return f"INVALID_INPUT: {wrong}"
    if isinstance(e, AppError):
        fields = ", ".join(f"{f.field}: {f.code}" for f in e.fields)
        return f"{e.code}: {e.message}" + (f" ({fields})" if fields else "")
    log.error("A step of the assistant failed", exc_info=e)
    return "SERVER_ERROR: Something went wrong on our side. Nothing was saved."


def _shown(result: Result) -> dict[str, Any]:
    return plain(result.model_dump(exclude_defaults=True))


async def carry_out(c: Context, agent: str, key: str, name: str, arguments: Any) -> AiAction:
    """One step the model asked for. Always leaves a line in the log, whatever happens."""
    started, tool = perf_counter(), tools_for(agent, c.actor.role).get(name)
    row = AiAction(
        conversation_id=c.conversation_id, acting_user_id=c.actor.user_id, agent=agent, tool=name, tool_use_id=key,
        risk=tool.risk if tool else "READ", arguments=arguments if isinstance(arguments, dict) else {},
        outcome="SUCCEEDED",
    )  # fmt: skip
    if tool is None:
        row.outcome, row.error = "REFUSED", "NOT_ALLOWED: This tool does not exist for this person."
    else:
        # The model and the person have to hear about any failure, whatever it is.
        try:
            await _run(c, tool, row, started)
            return row
        except Exception as e:
            key_of_row = row.id
            await c.db.rollback()
            # The service saves its change together with the line. If the line is there, so is the change.
            if key_of_row and (saved := await c.db.get(AiAction, key_of_row, populate_existing=True)):
                log.error("A change was saved, but its result could not be read", exc_info=e)
                return saved
            row = _copy(row, outcome="FAILED", error=_problem(e))
    row.duration_ms = round(1000 * (perf_counter() - started))
    c.db.add(row)
    await c.db.commit()
    return row


def _copy(row: AiAction, **changes: Any) -> AiAction:
    """A new line with the same content: the old object belongs to a transaction that was undone."""
    names = ("conversation_id", "acting_user_id", "agent", "tool", "tool_use_id", "risk", "arguments")
    return AiAction(**{name: getattr(row, name) for name in names}, **changes)


async def _run(c: Context, tool: Tool, row: AiAction, started: float) -> None:
    data = tool.input.model_validate(row.arguments)
    if tool.preview:
        preview = await tool.preview(c, data)
        await _wait_for_a_person(c, tool, row, preview)
    else:
        if tool.risk == "ROUTINE":
            c.db.add(row)
            await c.db.flush()
        result = await tool.run(c, data)
        row.result = _shown(result)
        c.db.add(row)
    row.duration_ms = round(1000 * (perf_counter() - started))
    await c.db.commit()


async def _wait_for_a_person(c: Context, tool: Tool, row: AiAction, preview: Preview) -> None:
    approval = tool.risk == "APPROVAL"
    row.outcome = "AWAITING_APPROVAL" if approval else "AWAITING_CONFIRMATION"
    row.summary = plain(preview.model_dump())
    await expire(c.db)
    # Two proposals of the same thing would only confuse whoever decides.
    await c.db.execute(select(func.pg_advisory_xact_lock(func.hashtext(f"assistant-{tool.name}"))))
    waiting = select(AiAction.id).where(
        AiAction.tool == tool.name, AiAction.outcome == row.outcome, AiAction.arguments == row.arguments
    )
    if not approval:
        waiting = waiting.where(
            AiAction.acting_user_id == c.actor.user_id, AiAction.created_at > now() - CONFIRMATION_TIME
        )
    if await c.db.scalar(waiting.limit(1)):
        raise AppError(409, "ALREADY_WAITING", "The same step is already waiting for a decision.")
    c.db.add(row)
    await c.db.flush()
    if not approval:
        return
    db_row = AiApproval(
        action_id=row.id, preview=row.summary, expected_version=preview.version, expires_at=now() + APPROVAL_TIME
    )
    c.db.add(db_row)
    await c.db.flush()
    name = await c.db.scalar(select(User.full_name).where(User.id == c.actor.user_id)) or ""
    others = [user for user in await administrators(c.db) if user != c.actor.user_id]
    await notify(c.db, others, "AI_APPROVAL", "approval", db_row.id, title=preview.title, name=name)


def for_model(row: AiAction) -> dict[str, Any]:
    """What the model is told about its step: the outcome from the log, and the result."""
    told: dict[str, Any] = {"outcome": row.outcome}
    if row.outcome in WAITING:
        told |= {"meaning": WAITING[row.outcome], "summary": row.summary}
    if row.result is not None:
        told |= row.result
    if row.error:
        told["error"] = row.error
    return {
        "type": "tool_result",
        "tool_use_id": row.tool_use_id,
        "content": json.dumps(told, ensure_ascii=False),
        **({"is_error": True} if row.outcome in ("FAILED", "REFUSED") else {}),
    }


async def _decide(
    c: Context, row: AiAction, approval: AiApproval | None, tell: Callable[[], Awaitable[None]] | None = None
) -> None:
    """Runs a step that a person agreed to. The decision, the change and the log line are saved together, or not."""
    key, approval_id, tool = row.id, approval.id if approval else None, registry.tools[row.tool]
    started = perf_counter()
    row.outcome, row.decided_at = "SUCCEEDED", now()
    await c.db.flush()
    try:
        result = await tool.run(c, tool.input.model_validate(row.arguments))
    except Exception as e:
        await c.db.rollback()
        error = _problem(e)
        if await c.db.scalar(select(AiAction.outcome).where(AiAction.id == key)) == "SUCCEEDED":
            log.error("A change was saved, but its result could not be read")
            return
        await c.db.execute(
            update(AiAction)
            .where(AiAction.id == key)
            .values(
                outcome="FAILED", error=error, decided_at=now(), duration_ms=round(1000 * (perf_counter() - started))
            )
        )
        if approval_id:
            # Nothing was approved in effect. Whoever still wants it has to propose it again.
            await c.db.execute(
                update(AiApproval).where(AiApproval.id == approval_id).values(decision="EXPIRED", decided_at=now())
            )
        await c.db.commit()
        raise e if isinstance(e, AppError) else AppError(500, "SERVER_ERROR", error.split(": ", 1)[1]) from e
    row.result, row.duration_ms = _shown(result), round(1000 * (perf_counter() - started))
    if tell:
        await tell()
    await c.db.commit()


async def _pending(db: AsyncSession, key: int) -> tuple[AiApproval, AiAction]:
    found = (
        await db.execute(
            select(AiApproval, AiAction)
            .join(AiAction, AiAction.id == AiApproval.action_id)
            .where(AiApproval.id == key)
            .with_for_update()
        )
    ).one_or_none()
    if found is None:
        raise not_found()
    approval, row = found
    if approval.decision != "PENDING":
        raise AppError(409, "ALREADY_DECIDED", "Somebody has already decided this.")
    if approval.expires_at <= now():
        await expire(db)
        await db.commit()
        raise AppError(409, "PROPOSAL_EXPIRED", "This proposal is too old. Ask for it again.")
    return approval, row


async def _tell_proposer(db: AsyncSession, actor: Actor, row: AiAction, approval: AiApproval, approved: bool) -> None:
    if row.acting_user_id != actor.user_id:
        kind = "AI_APPROVED" if approved else "AI_REJECTED"
        await notify(db, [row.acting_user_id], kind, "approval", approval.id, title=approval.preview["title"])  # type: ignore[arg-type]


async def approve(db: AsyncSession, actor: Actor, key: int, language: str) -> int:
    """Carried out as the administrator who approves, on exactly the record they were shown."""
    approval, row = await _pending(db, key)
    approval.decision, approval.decided_by, approval.decided_at = "APPROVED", actor.user_id, now()
    record(db, "approval.approved", actor.user_id, ("approval", key), tool=row.tool)
    c, action = Context(db, actor, language, row.conversation_id, approval.expected_version), row.id
    await _decide(c, row, approval, lambda: _tell_proposer(db, actor, row, approval, True))
    return action


async def reject(db: AsyncSession, actor: Actor, key: int) -> int:
    approval, row = await _pending(db, key)
    approval.decision, approval.decided_by, approval.decided_at = "REJECTED", actor.user_id, now()
    row.outcome, row.decided_at = "REJECTED", now()
    record(db, "approval.rejected", actor.user_id, ("approval", key), tool=row.tool)
    await _tell_proposer(db, actor, row, approval, False)
    await db.commit()
    return row.id


async def _prepared(db: AsyncSession, actor: Actor, key: int) -> AiAction:
    row = await db.scalar(
        select(AiAction)
        .where(AiAction.id == key, AiAction.acting_user_id == actor.user_id, AiAction.risk == "ROUTINE")
        .with_for_update()
    )
    if row is None:
        raise not_found()
    if row.outcome != "AWAITING_CONFIRMATION":
        raise AppError(409, "ALREADY_DECIDED", "This was already sent, declined or has expired.")
    if row.created_at + CONFIRMATION_TIME <= now():
        await expire(db)
        await db.commit()
        raise AppError(409, "PROPOSAL_EXPIRED", "This summary is too old. Ask for it again.")
    return row


async def confirm(db: AsyncSession, actor: Actor, key: int, language: str) -> int:
    row = await _prepared(db, actor, key)
    if row.tool not in tools_for(row.agent, actor.role):
        raise not_found()
    await _decide(Context(db, actor, language, row.conversation_id), row, None)
    return key


async def decline(db: AsyncSession, actor: Actor, key: int) -> int:
    row = await _prepared(db, actor, key)
    row.outcome, row.decided_at = "DECLINED", now()
    await db.commit()
    return row.id


async def expire(db: AsyncSession) -> None:
    """Closes what nobody decided in time. The caller commits."""
    await db.execute(
        text(
            "UPDATE ai_approvals SET decision = 'EXPIRED', decided_at = now() "
            "WHERE decision = 'PENDING' AND expires_at <= now()"
        )
    )
    await db.execute(
        text(
            "UPDATE ai_action_logs a SET outcome = 'EXPIRED', decided_at = now() WHERE outcome = 'AWAITING_APPROVAL' "
            "AND EXISTS (SELECT 1 FROM ai_approvals p WHERE p.action_id = a.id AND p.decision = 'EXPIRED')"
        )
    )
    await db.execute(
        text(
            "UPDATE ai_action_logs SET outcome = 'EXPIRED', decided_at = now() "
            "WHERE outcome = 'AWAITING_CONFIRMATION' AND created_at <= now() - make_interval(secs => :seconds)"
        ),
        {"seconds": CONFIRMATION_TIME.total_seconds()},
    )
