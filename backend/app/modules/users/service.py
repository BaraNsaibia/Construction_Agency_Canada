"""Accounts, managed by administrators."""

from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.db import fetch_page
from app.core.errors import AppError, not_found
from app.core.paging import Page, PageQuery, like
from app.modules.audit.service import record
from app.modules.auth.actor import Actor
from app.modules.auth.service import end_sessions, role_id
from app.modules.auth.tokens import cancel
from app.modules.users.models import Employee, Role, User
from app.modules.users.schemas import StaffInput, StaffRole, UserFilter, UserOut
from app.worker.mailer import require_email
from app.worker.queue import enqueue
from app.worker.tasks import account_email


def to_out(user: User) -> UserOut:
    return UserOut(
        id=user.id,
        full_name=user.full_name,
        email=user.email,
        role=user.role.code,
        is_active=user.is_active,
        is_open=user.password_hash is not None and user.email_verified_at is not None,
        is_demonstration=user.is_demonstration,
        created_at=user.created_at,
    )


async def list_users(db: AsyncSession, where: UserFilter, paging: PageQuery) -> Page[UserOut]:
    query = select(User).join(Role, Role.id == User.role_id)
    if where.q:
        query = query.where(or_(User.full_name.ilike(like(where.q)), User.email.ilike(like(where.q))))
    if where.role:
        query = query.where(Role.code == where.role)
    if where.is_active is not None:
        query = query.where(User.is_active == where.is_active)
    rows, total = await fetch_page(db, query.order_by(User.full_name, User.id), paging.page, paging.size)
    return Page(items=[to_out(row[0]) for row in rows], page=paging.page, page_size=paging.size, total=total)


async def invite(db: AsyncSession, actor: Actor | None, data: StaffInput) -> UserOut:
    """Nobody but the employee ever knows the password: they choose it through an emailed link. Without an actor the
    invitation comes from the server itself: app/first_admin.py."""
    require_email()
    user = User(
        email=data.email, full_name=data.full_name, language=data.language, role_id=await role_id(db, data.role)
    )
    db.add(user)
    try:
        await db.flush()
    except IntegrityError as e:
        await db.rollback()
        raise AppError(409, "EMAIL_IN_USE", "An account with this address already exists.", {"email": "in_use"}) from e
    db.add(Employee(user_id=user.id, job_title=data.job_title, phone=data.phone))
    record(db, "account.invited", actor.user_id if actor else None, ("user", user.id), role=data.role)
    await enqueue(db, account_email, user_id=user.id, kind="INVITATION")
    await db.commit()
    await db.refresh(user, ["role", "created_at"])
    return to_out(user)


async def lock_account(db: AsyncSession, user_id: int) -> User:
    # Changes to who may administer take turns, so two administrators cannot lock each other out.
    await db.execute(select(func.pg_advisory_xact_lock(func.hashtext("administrators"))))
    user = await db.scalar(select(User).where(User.id == user_id).with_for_update(of=User))
    if user is None:
        raise not_found()
    return user


async def keep_an_administrator(db: AsyncSession, leaving: User) -> None:
    others = await db.scalar(
        select(func.count())
        .select_from(User)
        .join(Role, Role.id == User.role_id)
        .where(Role.code == "ADMIN", User.is_active, User.password_hash.is_not(None), User.id != leaving.id)
    )
    if leaving.role.code == "ADMIN" and not others:
        raise AppError(409, "LAST_ADMINISTRATOR", "This is the only active administrator.")


async def set_active(db: AsyncSession, actor: Actor, user_id: int, active: bool) -> UserOut:
    user = await lock_account(db, user_id)
    if user.is_active != active:
        if not active:
            await keep_an_administrator(db, user)
            await end_sessions(db, user.id)
            await cancel(db, user.id)
        user.is_active = active
        record(db, "account.activated" if active else "account.deactivated", actor.user_id, ("user", user.id))
        await db.commit()
    return to_out(user)


async def set_role(db: AsyncSession, actor: Actor, user_id: int, role: StaffRole) -> UserOut:
    user = await lock_account(db, user_id)
    before = user.role.code
    if before == "CLIENT":
        raise AppError(409, "CLIENT_ACCOUNT", "A client account cannot become a staff account.")
    if before != role:
        await keep_an_administrator(db, user)
        user.role_id = await role_id(db, role)
        # The next sign-in starts with the new permissions and session length.
        await end_sessions(db, user.id)
        record(db, "account.role_changed", actor.user_id, ("user", user.id), before=before, after=role)
        await db.commit()
        await db.refresh(user, ["role"])
    return to_out(user)
