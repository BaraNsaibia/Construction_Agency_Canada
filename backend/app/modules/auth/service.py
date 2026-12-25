"""Sign-in, passwords and sessions of the administrators."""

from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError
from app.core.rate_limit import limit
from app.core.security import hash_password, needs_rehash, new_token, password_problem, verify_password
from app.modules.audit.service import record
from app.modules.auth import tokens
from app.modules.auth.actor import SESSION, Admin
from app.modules.auth.models import UserSession
from app.modules.auth.schemas import LinkPasswordInput, LoginInput, Me
from app.modules.users.models import Role, User
from app.worker.mailer import require_email
from app.worker.queue import enqueue
from app.worker.tasks import account_email

MINUTE, HOUR = timedelta(minutes=1), timedelta(hours=1)


@dataclass(frozen=True)
class Origin:
    """Where a request came from."""

    ip: str
    user_agent: str


@dataclass(frozen=True)
class NewSession:
    token: str
    max_age: int


def check_password_rules(password: str, email: str, field: str = "password") -> None:
    if problem := password_problem(password, email):
        raise AppError(422, "VALIDATION_FAILED", "This password is not accepted.", {field: problem})


def wrong_credentials() -> AppError:
    return AppError(401, "WRONG_CREDENTIALS", "The email address or password is not correct.")


async def login(db: AsyncSession, data: LoginInput, origin: Origin) -> NewSession:
    await limit("login-ip", origin.ip, 100, 15 * MINUTE)
    await limit("login-both", f"{data.email}|{origin.ip}", 10, 15 * MINUTE)
    await limit("login-email", data.email, 50, HOUR)
    user = await db.scalar(select(User).where(User.email == data.email))
    correct = await verify_password(user.password_hash if user else None, data.password)
    # An account that is not an administrator's looks the same as one that does not exist.
    if not correct or user is None or user.role.code != "ADMIN":
        record(db, "session.refused", user.id if user else None, ("user", user.id) if user else None, origin.ip)
        await db.commit()
        raise wrong_credentials()
    # This answer is given only to someone who knows the password.
    if not user.is_active:
        raise AppError(403, "ACCOUNT_CLOSED", "This account has been deactivated. Please contact us.")
    # Checking takes a moment. If the password was reset meanwhile, the old one must not open a session.
    current = await db.scalar(select(User.password_hash).where(User.id == user.id).with_for_update())
    if current != user.password_hash:
        raise wrong_credentials()
    if user.password_hash and needs_rehash(user.password_hash):
        user.password_hash = await hash_password(data.password)
    token, digest = new_token()
    db.add(
        UserSession(
            user_id=user.id,
            token_hash=digest,
            ip=origin.ip,
            user_agent=origin.user_agent[:300],
            expires_at=datetime.now(UTC) + SESSION,
        )
    )
    record(db, "session.opened", user.id, ("user", user.id), origin.ip)
    await db.commit()
    return NewSession(token, int(SESSION.total_seconds()))


async def forgot_password(db: AsyncSession, email: str, origin: Origin) -> None:
    require_email()
    await limit("forgot-ip", origin.ip, 20, HOUR)
    await limit("forgot-email", email, 5, HOUR)
    known = select(User).join(Role, Role.id == User.role_id).where(User.email == email, User.is_active)
    user = await db.scalar(known.where(Role.code == "ADMIN"))
    if user:
        # An invited administrator who never opened the account gets the invitation again.
        invited = user.password_hash is None
        await enqueue(db, account_email, user_id=user.id, kind="INVITATION" if invited else "RESET_PASSWORD")
        await db.commit()


async def end_sessions(db: AsyncSession, user_id: int, keep: int | None = None) -> None:
    await db.execute(delete(UserSession).where(UserSession.user_id == user_id, UserSession.id != (keep or 0)))


async def reset_password(db: AsyncSession, data: LinkPasswordInput, origin: Origin) -> None:
    await limit("link-ip", origin.ip, 40, HOUR)
    user = await tokens.find(db, data.token, "RESET_PASSWORD", "INVITATION")
    check_password_rules(data.password, user.email)
    first = user.password_hash is None
    user.password_hash = await hash_password(data.password)
    # The link came by email, so the address is proven.
    user.email_verified_at = user.email_verified_at or datetime.now(UTC)
    await tokens.cancel(db, user.id)
    await end_sessions(db, user.id)
    record(db, "account.opened" if first else "password.reset", user.id, ("user", user.id), origin.ip)
    if not first:
        await enqueue(db, account_email, user_id=user.id, kind="PASSWORD_CHANGED")
    await db.commit()


async def change_password(db: AsyncSession, admin: Admin, current: str, new: str, origin: Origin) -> None:
    await limit("change-password", str(admin.user_id), 10, HOUR)
    user = await db.get_one(User, admin.user_id)
    if not await verify_password(user.password_hash, current):
        raise AppError(
            422, "VALIDATION_FAILED", "The current password is not correct.", {"current_password": "wrong_password"}
        )
    check_password_rules(new, user.email, "new_password")
    user.password_hash = await hash_password(new)
    await tokens.cancel(db, user.id)
    await end_sessions(db, user.id, keep=admin.session_id)
    record(db, "password.changed", user.id, ("user", user.id), origin.ip)
    await enqueue(db, account_email, user_id=user.id, kind="PASSWORD_CHANGED")
    await db.commit()


async def logout(db: AsyncSession, admin: Admin) -> None:
    await db.execute(delete(UserSession).where(UserSession.id == admin.session_id))
    record(db, "session.closed", admin.user_id, ("user", admin.user_id))
    await db.commit()


async def me(db: AsyncSession, admin: Admin) -> Me:
    return Me.model_validate(await db.get_one(User, admin.user_id), from_attributes=True)
