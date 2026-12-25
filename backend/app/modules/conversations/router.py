"""The same three conversations, reached by clients through the portal and by staff through the record."""

from fastapi import APIRouter

from app.core.db import Db
from app.core.inputs import Reference
from app.modules.auth.actor import ClientOnly, StaffOnly
from app.modules.conversations import notes, service
from app.modules.conversations.notes import NoteOut
from app.modules.conversations.schemas import MessageInput, MessageOut, Thread
from app.modules.conversations.subjects import Kind

portal = APIRouter(prefix="/portal", tags=["Client portal"])
staff = APIRouter(tags=["Conversations, staff"])


@portal.get("/messages")
async def threads(db: Db, actor: ClientOnly) -> list[Thread]:
    """One's own conversations, the newest first."""
    return await service.threads(db, actor)


def _add(kind: Kind, plural: str) -> None:
    async def client_read(reference: Reference, db: Db, actor: ClientOnly) -> list[MessageOut]:
        """The conversation about one's own project, request or remark."""
        return await service.list_messages(db, actor, kind, reference)

    async def client_write(reference: Reference, data: MessageInput, db: Db, actor: ClientOnly) -> MessageOut:
        """Writes to the people responsible."""
        return await service.post(db, actor, kind, reference, data.body)

    async def staff_read(reference: Reference, db: Db, actor: StaffOnly) -> list[MessageOut]:
        """The conversation with the client about this record."""
        return await service.list_messages(db, actor, kind, reference)

    async def staff_write(reference: Reference, data: MessageInput, db: Db, actor: StaffOnly) -> MessageOut:
        """Answers the client."""
        return await service.post(db, actor, kind, reference, data.body)

    async def read_notes(reference: Reference, db: Db, actor: StaffOnly) -> list[NoteOut]:
        """Internal notes about this record. Clients never see them."""
        return await notes.list_notes(db, actor, kind, reference)

    async def write_note(reference: Reference, data: MessageInput, db: Db, actor: StaffOnly) -> None:
        """Adds an internal note."""
        await notes.add_note(db, actor, kind, reference, data.body)

    staff.get(f"/{plural}/{{reference}}/notes", name=f"{kind}_notes")(read_notes)
    staff.post(f"/{plural}/{{reference}}/notes", status_code=204, name=f"{kind}_note")(write_note)
    path = f"/{plural}/{{reference}}/messages"
    for router, who, read, write in (
        (portal, "client", client_read, client_write),
        (staff, "staff", staff_read, staff_write),
    ):
        router.get(path, name=f"{who}_{kind}_messages")(read)
        router.post(path, status_code=201, name=f"{who}_{kind}_message")(write)


_add("project", "projects")
_add("request", "requests")
_add("complaint", "complaints")
