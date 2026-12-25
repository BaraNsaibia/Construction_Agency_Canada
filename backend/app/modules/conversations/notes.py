"""Internal notes. They live in their own table, and no client route reaches this module."""

from datetime import datetime

from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.audit.service import record
from app.modules.auth.actor import Actor
from app.modules.conversations.models import InternalNote
from app.modules.conversations.subjects import Kind, find
from app.modules.users.models import User


class NoteOut(BaseModel):
    id: int
    author: str
    body: str
    created_at: datetime


async def list_notes(db: AsyncSession, actor: Actor, kind: Kind, reference: str) -> list[NoteOut]:
    subject = await find(db, actor, kind, reference)
    rows = await db.execute(
        select(InternalNote, User.full_name)
        .join(User, User.id == InternalNote.author_id)
        .where(getattr(InternalNote, f"{kind}_id") == subject.id)
        .order_by(InternalNote.id.desc())
        .limit(200)
    )
    return [NoteOut(id=n.id, author=author, body=n.body, created_at=n.created_at) for n, author in rows]


async def add_note(db: AsyncSession, actor: Actor, kind: Kind, reference: str, body: str) -> None:
    subject = await find(db, actor, kind, reference)
    note = InternalNote(author_id=actor.user_id, body=body, **{f"{kind}_id": subject.id})
    db.add(note)
    await db.flush()
    record(db, "note.added", actor.user_id, (kind, subject.id), note=note.id)
    await db.commit()
