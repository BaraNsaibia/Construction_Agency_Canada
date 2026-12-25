"""The form of the website, and the inbox in which administrators read what it sends."""

from fastapi import APIRouter

from app.core.db import Db
from app.core.paging import Paging, Search
from app.modules.auth.actor import SignedIn
from app.modules.auth.router import From
from app.modules.auth.schemas import Accepted
from app.modules.inbox import service
from app.modules.inbox.schemas import (
    HandledInput,
    Inbox,
    Kind,
    Message,
    QuestionInput,
    Receipt,
    Reference,
    RequestInput,
)

form = APIRouter(prefix="/public", tags=["Website"])
router = APIRouter(prefix="/inbox", tags=["Inbox"])


@form.post("/requests", status_code=201)
async def send_request(data: RequestInput, db: Db, origin: From) -> Receipt:
    """A quote request from a visitor."""
    return Receipt(reference=await service.send_request(db, data, origin.ip))


@form.post("/contact", status_code=202)
async def send_question(data: QuestionInput, db: Db, origin: From) -> Accepted:
    """A question from a visitor."""
    await service.send_question(db, data, origin.ip)
    return Accepted()


@router.get("")
async def messages(
    db: Db, _: SignedIn, paging: Paging, q: Search = "", kind: Kind | None = None, handled: bool | None = None
) -> Inbox:
    """Quote requests and questions from the website, newest first."""
    return await service.messages(db, paging, q.strip(), kind, handled)


@router.get("/{reference}")
async def message(reference: Reference, db: Db, _: SignedIn) -> Message:
    """One of them."""
    return await service.message(db, reference)


@router.put("/{reference}/handled")
async def set_handled(reference: Reference, data: HandledInput, db: Db, admin: SignedIn) -> Message:
    """Marks a message as handled, or puts it back among those that wait for an answer."""
    return await service.set_handled(db, admin, reference, data.handled)
