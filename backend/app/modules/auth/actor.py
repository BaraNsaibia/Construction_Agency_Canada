"""Who is making this request. Only administrators have an account that opens."""

from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Annotated

from fastapi import Depends, Request
from sqlalchemy import select, update

from app.core.config import get_settings
from app.core.db import Db
from app.core.errors import AppError
from app.core.security import hash_token
from app.modules.auth.models import UserSession
from app.modules.users.models import Role, User

SESSION, IDLE = timedelta(days=7), timedelta(hours=12)


@dataclass(frozen=True)
class Admin:
    user_id: int
    session_id: int


async def current_admin(request: Request, db: Db) -> Admin:
    refused = AppError(401, "NOT_SIGNED_IN", "Please sign in to continue.")
    token = request.cookies.get(get_settings().cookie_name)
    if not token:
        raise refused
    now = datetime.now(UTC)
    row = (
        await db.execute(
            select(UserSession.id, UserSession.last_seen_at, User.id)
            .join(User, User.id == UserSession.user_id)
            .join(Role, Role.id == User.role_id)
            .where(
                UserSession.token_hash == hash_token(token),
                UserSession.expires_at > now,
                UserSession.last_seen_at > now - IDLE,
                User.is_active,
                Role.code == "ADMIN",
            )
        )
    ).one_or_none()
    if row is None:
        raise refused
    session_id, seen, user_id = row
    if seen < now - timedelta(minutes=5):
        await db.execute(update(UserSession).where(UserSession.id == session_id).values(last_seen_at=now))
        await db.commit()
    return Admin(user_id, session_id)


SignedIn = Annotated[Admin, Depends(current_admin)]
