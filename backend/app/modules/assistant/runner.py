"""One answer: ask Claude, carry out the steps it asks for, give back the results, and so on until it is done.

The work runs beside the request that started it. If the browser goes away, the answer is still finished and saved."""

import asyncio
import json
import logging
from collections.abc import AsyncIterator, Awaitable, Callable
from dataclasses import dataclass
from time import monotonic
from typing import Any

from sqlalchemy import select, text, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.clock import company_zone, now
from app.core.db import get_sessionmaker
from app.modules.assistant import actions, claude, service
from app.modules.assistant.agents import AGENTS, definitions
from app.modules.assistant.models import AiAction, AiConversation, AiMessage
from app.modules.assistant.toolkit import Context
from app.modules.auth.actor import Actor

log = logging.getLogger("corbel.assistant")
MOST_STEPS = 12
LONGEST_ANSWER = 180  # seconds before no new step is started
HEARTBEAT = 15
ROLES = {"ADMIN": "administrator", "PROJECT_MANAGER": "project manager", "CLIENT": "client"}

Emit = Callable[[str, dict[str, Any]], Awaitable[None]]
_running: set[asyncio.Task[None]] = set()


@dataclass(frozen=True)
class Task:
    actor: Actor
    language: str
    agent: str
    conversation_id: int


async def _context(db: AsyncSession, actor: Actor, language: str, conversation: AiConversation) -> str:
    """What the application tells the assistant before each question. It never goes into the instructions, so those can
    stay the same and be read from the cache."""
    zone = await company_zone(db)
    company = await db.scalar(text("SELECT name FROM company_settings")) or ""
    lines = [
        f"Now: {now().astimezone(zone).strftime('%A %Y-%m-%d %H:%M')} ({zone.key})",
        f"Company: {company}",
        f"You are talking to: {ROLES[actor.role]}",
        f"Language of the account: {'French' if language == 'fr' else 'English'}",
    ]
    since = await db.scalar(
        select(AiMessage.created_at)
        .where(AiMessage.conversation_id == conversation.id)
        .order_by(AiMessage.id.desc())
        .limit(1)
    )
    if since:
        decided = await db.scalars(
            select(AiAction)
            .where(AiAction.conversation_id == conversation.id, AiAction.decided_at > since)
            .order_by(AiAction.decided_at)
        )
        for row in decided:
            told = {"tool": row.tool, "outcome": row.outcome, "result": row.result, "error": row.error}
            told = {name: value for name, value in told.items() if value is not None}
            lines.append(f"Since your last message, a waiting step was decided: {json.dumps(told, ensure_ascii=False)}")
    return "<context>\n" + "\n".join(lines) + "\n</context>"


async def begin(db: AsyncSession, actor: Actor, key: int, question: str) -> Task:
    """Saves the question. From here on the answer is owed, whatever happens to the browser."""
    conversation = await service.claim(db, actor, key)
    language = await service.language_of(db, actor)
    context = await _context(db, actor, language, conversation)
    if conversation.title is None:
        line = " ".join(question.split())
        title = line if len(line) <= 80 else line[:79].rsplit(" ", 1)[0] + "…"
        await db.execute(update(AiConversation).where(AiConversation.id == key).values(title=title))
    content = [{"type": "text", "text": context}, {"type": "text", "text": question}]
    db.add(AiMessage(conversation_id=key, role="user", content=content))
    await db.commit()
    return Task(actor, language, conversation.agent, key)


async def _save(task: Task, role: str, content: list[dict[str, Any]], **more: Any) -> None:
    async with get_sessionmaker().begin() as db:
        db.add(AiMessage(conversation_id=task.conversation_id, role=role, content=content, **more))


async def _step(task: Task, block: dict[str, Any], emit: Emit) -> dict[str, Any]:
    await emit("step", {"id": block["id"], "tool": block["name"]})
    async with get_sessionmaker()() as db:
        c = Context(db, task.actor, task.language, task.conversation_id)
        row = await actions.carry_out(c, task.agent, block["id"], block["name"], block["input"])
        told, key = actions.for_model(row), row.id
        shown = await service.action(db, task.actor, key)
    await emit("action", shown.model_dump(mode="json"))
    return told


async def answer(task: Task, emit: Emit) -> str | None:
    """Returns why there is no complete answer, or nothing."""
    system, tools = AGENTS[task.agent].prompt, definitions(task.agent, task.actor.role)
    until = monotonic() + LONGEST_ANSWER
    for _ in range(MOST_STEPS):
        if monotonic() > until:
            break
        async with get_sessionmaker()() as db:
            messages = claude.history(await service.messages_of(db, task.conversation_id))
        try:
            reply = await claude.ask(system, tools, messages, lambda part: emit("text", {"text": part}))
        except claude.NoReply as e:
            await _save(task, "assistant", [], problem=e.code)
            return e.code
        # Saved before anything is carried out, so that no step can happen without a trace of who asked for it.
        await _save(
            task, "assistant", reply.content, problem=reply.problem, model=reply.model,
            input_tokens=reply.input_tokens, cached_tokens=reply.cached_tokens, output_tokens=reply.output_tokens,
        )  # fmt: skip
        if reply.problem:
            return reply.problem
        if reply.stop == "tool_use":
            results = [await _step(task, block, emit) for block in reply.content if block["type"] == "tool_use"]
            await _save(task, "user", results)
        elif reply.stop != "pause_turn":
            return None
    await _save(task, "assistant", [], problem="AI_TOO_LONG")
    return "AI_TOO_LONG"


async def _work(task: Task, emit: Emit) -> None:
    problem: str | None = "SERVER_ERROR"
    try:
        problem = await answer(task, emit)
    except Exception:
        log.exception("An answer stopped with an error")
        await _save(task, "assistant", [], problem="SERVER_ERROR")
    finally:
        async with get_sessionmaker().begin() as db:
            await db.execute(
                update(AiConversation).where(AiConversation.id == task.conversation_id).values(busy_until=None)
            )
        await emit("done", {"problem": problem})


async def stream(task: Task) -> AsyncIterator[str]:
    """The answer as server-sent events. Closing the browser ends the events, not the work."""
    queue: asyncio.Queue[tuple[str, dict[str, Any]]] = asyncio.Queue()

    async def emit(name: str, data: dict[str, Any]) -> None:
        queue.put_nowait((name, data))

    working = asyncio.create_task(_work(task, emit))
    _running.add(working)
    working.add_done_callback(_running.discard)
    while True:
        try:
            name, data = await asyncio.wait_for(queue.get(), HEARTBEAT)
        except TimeoutError:
            if working.done():
                return
            yield ": still here\n\n"
            continue
        yield f"event: {name}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"
        if name == "done":
            return
