import asyncio
from collections.abc import AsyncIterator

from fastapi import APIRouter, Request
from fastapi.responses import StreamingResponse

from app.core.db import get_sessionmaker
from app.core.errors import AppError
from app.modules.auth.actor import Actor, current_actor
from app.realtime.hub import hub

router = APIRouter(tags=["Live updates"])
HEARTBEAT = 25
RECHECK = 8  # heartbeats between two looks at the session


async def identify(request: Request) -> Actor:
    # Not a dependency: that would hold a database connection for as long as the page is open.
    async with get_sessionmaker()() as db:
        return await current_actor(request, db)


async def stream(request: Request, actor: Actor) -> AsyncIterator[str]:
    async with hub.subscribe(actor.user_id, staff=actor.role != "CLIENT") as queue:
        yield "retry: 4000\n\n"
        beats = 0
        while True:
            try:
                topic = await asyncio.wait_for(queue.get(), HEARTBEAT)
                yield f"data: {topic}\n\n"
            except TimeoutError:
                beats += 1
                yield ": still here\n\n"
                if beats % RECHECK == 0:
                    try:
                        await identify(request)
                    except AppError:
                        return


@router.get("/events", response_class=StreamingResponse, responses={200: {"content": {"text/event-stream": {}}}})
async def events(request: Request) -> StreamingResponse:
    """Server-sent events. Each message names a kind of record to fetch again."""
    actor = await identify(request)
    hub.require_room(actor.user_id)
    return StreamingResponse(
        stream(request, actor), media_type="text/event-stream", headers={"X-Accel-Buffering": "no"}
    )
