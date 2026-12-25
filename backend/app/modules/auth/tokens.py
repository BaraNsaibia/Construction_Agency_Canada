"""Single-use links sent by email."""

from datetime import UTC, datetime, timedelta

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError
from app.core.security import hash_token, new_token
from app.modules.auth.models import AuthToken
from app.modules.users.models import Role, User

LIFETIME = {
    "RESET_PASSWORD": timedelta(hours=1),
    "INVITATION": timedelta(hours=72),
}


async def cancel(db: AsyncSession, user_id: int, *purposes: str) -> None:
    query = update(AuthToken).where(AuthToken.user_id == user_id, AuthToken.used_at.is_(None))
    if purposes:
        query = query.where(AuthToken.purpose.in_(purposes))
    await db.execute(query.values(used_at=datetime.now(UTC)))


async def issue(db: AsyncSession, user_id: int, purpose: str) -> str:
    """Replaces any earlier link of the same kind."""
    await cancel(db, user_id, purpose)
    token, digest = new_token()
    db.add(
        AuthToken(user_id=user_id, purpose=purpose, token_hash=digest, expires_at=datetime.now(UTC) + LIFETIME[purpose])
    )
    return token


async def find(db: AsyncSession, token: str, *purposes: str) -> User:
    """The account a link belongs to. Its row stays locked, so one link cannot be used twice at once."""
    user = await db.scalar(
        select(User)
        .join(AuthToken, AuthToken.user_id == User.id)
        .join(Role, Role.id == User.role_id)
        .where(
            AuthToken.token_hash == hash_token(token),
            AuthToken.purpose.in_(purposes),
            AuthToken.used_at.is_(None),
            AuthToken.expires_at > datetime.now(UTC),
            User.is_active,
            Role.code == "ADMIN",
        )
        .with_for_update(of=[User, AuthToken])
    )
    if user is None:
        raise AppError(400, "LINK_INVALID", "This link has expired or was already used.")
    return user
