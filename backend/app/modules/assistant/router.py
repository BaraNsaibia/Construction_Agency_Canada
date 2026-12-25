from typing import Annotated

from fastapi import APIRouter, Depends, Query
from fastapi.responses import StreamingResponse

from app.core.db import Db, get_sessionmaker
from app.core.paging import Page, Paging
from app.modules.assistant import actions, runner, service
from app.modules.assistant.schemas import (
    Action,
    Assistant,
    Conversation,
    ConversationRow,
    NewConversation,
    Outcome,
    Question,
    Report,
    ReportKind,
    ReportRow,
)
from app.modules.assistant.toolkit import Risk
from app.modules.auth.actor import Actor, AdminOnly, ManagersOnly, SignedIn
from app.realtime.router import identify

router = APIRouter(prefix="/assistant", tags=["Assistant"])
# Holds no database connection for as long as the answer takes.
Identified = Annotated[Actor, Depends(identify)]


@router.get("")
async def overview(actor: SignedIn) -> Assistant:
    """Whether the assistants are set up, and which ones this person may use."""
    return service.overview(actor)


@router.get("/conversations")
async def conversations(db: Db, actor: SignedIn) -> list[ConversationRow]:
    """One's own conversations with the assistant."""
    return await service.list_conversations(db, actor)


@router.post("/conversations", status_code=201)
async def start(db: Db, actor: SignedIn, data: NewConversation) -> Conversation:
    """Starts a conversation."""
    return await service.read(db, actor, await service.start(db, actor, data.agent))


@router.get("/conversations/{key}")
async def conversation(db: Db, actor: SignedIn, key: int) -> Conversation:
    """One conversation with its answers, look-ups and prepared actions."""
    return await service.read(db, actor, key)


@router.post(
    "/conversations/{key}/messages",
    response_class=StreamingResponse,
    responses={200: {"content": {"text/event-stream": {}}}},
)
async def ask(actor: Identified, key: int, data: Question) -> StreamingResponse:
    """Asks a question. The answer comes as server-sent events: `text`, `step`, `action`, and `done` at the end."""
    async with get_sessionmaker()() as db:
        task = await runner.begin(db, actor, key, data.text)
    return StreamingResponse(runner.stream(task), media_type="text/event-stream", headers={"X-Accel-Buffering": "no"})


@router.post("/actions/{key}/confirm")
async def confirm(db: Db, actor: SignedIn, key: int) -> Action:
    """Sends what the assistant prepared, as the person who asked for it."""
    language = await service.language_of(db, actor)
    return await service.action(db, actor, await actions.confirm(db, actor, key, language))


@router.post("/actions/{key}/decline")
async def decline(db: Db, actor: SignedIn, key: int) -> Action:
    """Drops an action that was only prepared."""
    return await service.action(db, actor, await actions.decline(db, actor, key))


@router.get("/actions")
async def log(
    db: Db,
    actor: ManagersOnly,
    paging: Paging,
    waiting: bool = False,
    risk: Annotated[list[Risk] | None, Query()] = None,
    outcome: Annotated[list[Outcome] | None, Query()] = None,
) -> Page[Action]:
    """What the assistants did. A project manager sees what they asked for themselves."""
    return await service.list_actions(db, actor, paging, waiting, list(risk or []), list(outcome or []))


@router.post("/approvals/{key}/approve")
async def approve(db: Db, actor: AdminOnly, key: int) -> Action:
    """Carries out what an assistant asked for, if the record has not changed since."""
    language = await service.language_of(db, actor)
    return await service.action(db, actor, await actions.approve(db, actor, key, language))


@router.post("/approvals/{key}/reject")
async def reject(db: Db, actor: AdminOnly, key: int) -> Action:
    """Refuses what an assistant asked for."""
    return await service.action(db, actor, await actions.reject(db, actor, key))


@router.get("/reports")
async def reports(db: Db, actor: ManagersOnly, paging: Paging, kind: ReportKind | None = None) -> Page[ReportRow]:
    """Reports written by the assistants."""
    return await service.list_reports(db, actor, paging, kind)


@router.get("/reports/{key}")
async def report(db: Db, actor: ManagersOnly, key: int) -> Report:
    """One report, with figures taken from the database."""
    return await service.report(db, actor, key)
