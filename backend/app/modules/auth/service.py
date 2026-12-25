"""Registration, sign-in, password changes and sessions."""

import re
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from sqlalchemy import delete, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError, not_found
from app.core.rate_limit import allowed, limit
from app.core.security import hash_password, needs_rehash, new_token, password_problem, verify_password
from app.modules.audit.service import record
from app.modules.auth import tokens
from app.modules.auth.actor import Actor, session_length
from app.modules.auth.models import UserSession
from app.modules.auth.schemas import LinkPasswordInput, LoginInput, Me, ProfileInput, RegisterInput, SessionOut
from app.modules.users.models import Client, Employee, Role, User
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


async def role_id(db: AsyncSession, code: str) -> int:
    return (await db.scalars(select(Role.id).where(Role.code == code))).one()


async def register(db: AsyncSession, data: RegisterInput, origin: Origin) -> None:
    """The caller learns nothing about whether the address was known. The email says what happened."""
    require_email()
    check_password_rules(data.password, data.email)
    await limit("register-ip", origin.ip, 20, HOUR)
    await limit("register-email", data.email, 5, HOUR)
    hashed = await hash_password(data.password)
    user = await db.scalar(select(User).where(User.email == data.email).with_for_update(of=User))
    if user is None:
        user = User(
            email=data.email,
            full_name=data.full_name,
            password_hash=hashed,
            language=data.language,
            role_id=await role_id(db, "CLIENT"),
        )
        db.add(user)
        try:
            await db.flush()
        except IntegrityError:  # The same address registered a moment ago in another request.
            await db.rollback()
            return
        db.add(Client(user_id=user.id, phone=data.phone))
        record(db, "account.registered", user.id, ("user", user.id), origin.ip)
        await enqueue(db, account_email, user_id=user.id, kind="VERIFY_EMAIL")
    elif user.is_active and user.role.code == "CLIENT" and user.email_verified_at is None:
        # Safe to replace: the account opens only for someone who has both the email and this password.
        user.password_hash, user.full_name, user.language = hashed, data.full_name, data.language
        await enqueue(db, account_email, user_id=user.id, kind="VERIFY_EMAIL")
    elif user.is_active:
        await enqueue(db, account_email, user_id=user.id, kind="ALREADY_REGISTERED")
    await db.commit()


async def start_session(db: AsyncSession, user: User, origin: Origin) -> NewSession:
    token, digest = new_token()
    length = session_length(user.role.code).total
    db.add(
        UserSession(
            user_id=user.id,
            token_hash=digest,
            ip=origin.ip,
            user_agent=origin.user_agent[:300],
            expires_at=datetime.now(UTC) + length,
        )
    )
    record(db, "session.opened", user.id, ("user", user.id), origin.ip)
    return NewSession(token, int(length.total_seconds()))


async def login(db: AsyncSession, data: LoginInput, origin: Origin) -> NewSession:
    await limit("login-ip", origin.ip, 100, 15 * MINUTE)
    await limit("login-both", f"{data.email}|{origin.ip}", 10, 15 * MINUTE)
    await limit("login-email", data.email, 50, HOUR)
    user = await db.scalar(select(User).where(User.email == data.email))
    if not await verify_password(user.password_hash if user else None, data.password) or user is None:
        record(db, "session.refused", user.id if user else None, ("user", user.id) if user else None, origin.ip)
        await db.commit()
        raise wrong_credentials()
    # The next two answers are given only to someone who knows the password.
    if not user.is_active:
        raise AppError(403, "ACCOUNT_CLOSED", "This account has been deactivated. Please contact us.")
    if user.email_verified_at is None:
        if not await allowed("verify-email", user.email, 3, HOUR):
            await enqueue(db, account_email, user_id=user.id, kind="VERIFY_EMAIL")
            await db.commit()
        raise AppError(403, "EMAIL_NOT_VERIFIED", "Confirm your email address first. We have sent you the link again.")
    # Checking takes a moment. If the password was reset meanwhile, the old one must not open a session.
    current = await db.scalar(select(User.password_hash).where(User.id == user.id).with_for_update())
    if current != user.password_hash:
        raise wrong_credentials()
    if user.password_hash and needs_rehash(user.password_hash):
        user.password_hash = await hash_password(data.password)
    session = await start_session(db, user, origin)
    await db.commit()
    return session


async def mark_verified(db: AsyncSession, user: User) -> None:
    """The address is proven, so earlier website requests from it now belong to this client."""
    if user.email_verified_at is not None:
        return
    user.email_verified_at = datetime.now(UTC)
    await db.execute(
        text(
            "UPDATE service_requests r SET client_id = c.id FROM clients c "
            "WHERE c.user_id = :user AND r.client_id IS NULL AND r.contact_email = CAST(:email AS citext)"
        ),
        {"user": user.id, "email": user.email},
    )
    # A request may have become a project before its client had an account.
    await db.execute(
        text(
            "UPDATE projects p SET client_id = r.client_id "
            "FROM service_requests r JOIN clients c ON c.id = r.client_id "
            "WHERE p.source_request_id = r.id AND p.client_id IS NULL AND c.user_id = :user"
        ),
        {"user": user.id},
    )


async def verify_email(db: AsyncSession, data: LinkPasswordInput, origin: Origin) -> NewSession:
    """Needs the password as well as the link. Otherwise a stranger could register someone else's address,
    wait for them to click the link, and share the account."""
    await limit("link-ip", origin.ip, 40, HOUR)
    await limit("link", data.token, 10, HOUR)
    user = await tokens.find(db, data.token, "VERIFY_EMAIL")
    if not await verify_password(user.password_hash, data.password):
        raise AppError(
            401, "WRONG_PASSWORD", "This is not the password chosen for this account.", {"password": "wrong_password"}
        )
    await mark_verified(db, user)
    await tokens.cancel(db, user.id)
    record(db, "account.verified", user.id, ("user", user.id), origin.ip)
    session = await start_session(db, user, origin)
    await db.commit()
    return session


async def forgot_password(db: AsyncSession, email: str, origin: Origin) -> None:
    require_email()
    await limit("forgot-ip", origin.ip, 20, HOUR)
    await limit("forgot-email", email, 5, HOUR)
    user = await db.scalar(select(User).where(User.email == email, User.is_active))
    if user:
        # An invited employee who never opened the account gets the invitation again.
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
    await mark_verified(db, user)
    await tokens.cancel(db, user.id)
    await end_sessions(db, user.id)
    record(db, "account.opened" if first else "password.reset", user.id, ("user", user.id), origin.ip)
    if not first:
        await enqueue(db, account_email, user_id=user.id, kind="PASSWORD_CHANGED")
    await db.commit()


async def change_password(db: AsyncSession, actor: Actor, current: str, new: str, origin: Origin) -> None:
    await limit("change-password", str(actor.user_id), 10, HOUR)
    user = await db.get_one(User, actor.user_id)
    if not await verify_password(user.password_hash, current):
        raise AppError(
            422, "VALIDATION_FAILED", "The current password is not correct.", {"current_password": "wrong_password"}
        )
    check_password_rules(new, user.email, "new_password")
    user.password_hash = await hash_password(new)
    await tokens.cancel(db, user.id)
    await end_sessions(db, user.id, keep=actor.session_id)
    record(db, "password.changed", user.id, ("user", user.id), origin.ip)
    await enqueue(db, account_email, user_id=user.id, kind="PASSWORD_CHANGED")
    await db.commit()


async def logout(db: AsyncSession, actor: Actor) -> None:
    await db.execute(delete(UserSession).where(UserSession.id == actor.session_id))
    record(db, "session.closed", actor.user_id, ("user", actor.user_id))
    await db.commit()


async def me(db: AsyncSession, actor: Actor) -> Me:
    user = await db.get_one(User, actor.user_id)
    client = await db.get(Client, actor.client_id) if actor.client_id else None
    employee = await db.get(Employee, actor.employee_id) if actor.employee_id else None
    phone = client.phone if client else employee.phone if employee else None
    return Me(
        full_name=user.full_name,
        email=user.email,
        role=actor.role,
        language=user.language,
        phone=phone,
        company_name=client.company_name if client else None,
        is_demonstration=user.is_demonstration,
    )


async def update_profile(db: AsyncSession, actor: Actor, data: ProfileInput) -> Me:
    sent = data.model_dump(exclude_unset=True)
    user = await db.get_one(User, actor.user_id)
    owner = (
        await db.get(Client, actor.client_id)
        if actor.client_id
        else await db.get(Employee, actor.employee_id)
        if actor.employee_id
        else None
    )
    changed = []
    for name, value in sent.items():
        target = user if name in ("full_name", "language") else owner
        if target is None or not hasattr(target, name):
            raise AppError(422, "VALIDATION_FAILED", "Your account does not have this field.", {name: "not_available"})
        if value is None and target is user:
            raise AppError(422, "VALIDATION_FAILED", "This field cannot be empty.", {name: "missing"})
        if getattr(target, name) != value:
            setattr(target, name, value)
            changed.append(name)
    if changed:
        # Which fields changed is enough. The log does not need the personal data itself.
        record(db, "profile.updated", user.id, ("user", user.id), fields=changed)
        await db.commit()
    return await me(db, actor)


def describe_device(user_agent: str | None) -> str:
    """For example "Edge, Windows". Empty when unknown."""
    ua = user_agent or ""
    browser = next(
        (
            name
            for mark, name in [
                ("Edg", "Edge"),
                ("OPR/", "Opera"),
                ("Firefox/", "Firefox"),
                ("Chrome/", "Chrome"),
                ("Safari/", "Safari"),
            ]
            if mark in ua
        ),
        "",
    )
    system = next(
        (
            name
            for pattern, name in [
                ("iPhone|iPad", "iOS"),
                ("Android", "Android"),
                ("Windows", "Windows"),
                ("Mac OS", "macOS"),
                ("Linux", "Linux"),
            ]
            if re.search(pattern, ua)
        ),
        "",
    )
    return ", ".join(part for part in (browser, system) if part)


async def list_sessions(db: AsyncSession, actor: Actor) -> list[SessionOut]:
    now = datetime.now(UTC)
    rows = await db.scalars(
        select(UserSession)
        .where(
            UserSession.user_id == actor.user_id,
            UserSession.expires_at > now,
            UserSession.last_seen_at > now - session_length(actor.role).idle,
        )
        .order_by(UserSession.last_seen_at.desc())
    )
    return [
        SessionOut(
            id=s.id,
            is_current=s.id == actor.session_id,
            device=describe_device(s.user_agent),
            created_at=s.created_at,
            last_seen_at=s.last_seen_at,
        )
        for s in rows
    ]


async def end_session(db: AsyncSession, actor: Actor, session_id: int) -> None:
    found = await db.execute(
        delete(UserSession)
        .where(UserSession.id == session_id, UserSession.user_id == actor.user_id)
        .returning(UserSession.id)
    )
    if found.one_or_none() is None:
        raise not_found()
    record(db, "session.closed", actor.user_id, ("user", actor.user_id))
    await db.commit()
