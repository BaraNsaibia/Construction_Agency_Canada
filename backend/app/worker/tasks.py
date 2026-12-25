"""Jobs run by the worker process."""

from datetime import UTC, datetime, timedelta

from procrastinate import RetryStrategy
from sqlalchemy import delete, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.db import get_sessionmaker
from app.modules.auth import tokens
from app.modules.auth.emails import Kind, compose
from app.modules.auth.models import AuthToken, UserSession
from app.modules.inbox import emails as notices
from app.modules.inbox.models import ContactSubmission, ServiceRequest
from app.modules.users.models import User
from app.worker.mailer import send_email
from app.worker.queue import queue

RETRY = RetryStrategy(max_attempts=6, exponential_wait=5)


async def _company(db: AsyncSession) -> str:
    return await db.scalar(text("SELECT name FROM company_settings")) or "Corbel"


@queue.task(name="account_email", retry=RETRY)
async def account_email(user_id: int, kind: Kind) -> None:
    """The link is created here, not when the job is queued, so it is never stored in readable form."""
    async with get_sessionmaker()() as db:
        user = await db.scalar(select(User).where(User.id == user_id, User.is_active))
        if user is None or user.role.code != "ADMIN":
            return
        token = await tokens.issue(db, user.id, kind) if kind in tokens.LIFETIME else None
        company = await _company(db)
        await db.commit()
        subject, body = compose(kind, user.language, user.full_name, company, get_settings().public_url, token)
        await send_email(user.email, subject, body)


@queue.task(name="message_email", retry=RETRY)
async def message_email(reference: str, user_id: int) -> None:
    """Tells an administrator that somebody wrote. What was written stays behind the sign-in."""
    async with get_sessionmaker()() as db:
        user = await db.scalar(select(User).where(User.id == user_id, User.is_active))
        if reference.startswith("Q-"):
            sender = await db.scalar(select(ContactSubmission.name).where(ContactSubmission.id == int(reference[2:])))
        else:
            sender = await db.scalar(select(ServiceRequest.contact_name).where(ServiceRequest.reference == reference))
        if user is None or sender is None:
            return
        company = await _company(db)
    subject, body = notices.new_message(reference, user.language, sender, company, get_settings().public_url)
    await send_email(user.email, subject, body)


@queue.task(name="visitor_receipt", retry=RETRY)
async def visitor_receipt(request_id: int, language: str) -> None:
    """Goes to an address nobody has confirmed, so it repeats nothing that was typed into the form."""
    async with get_sessionmaker()() as db:
        row = await db.get(ServiceRequest, request_id)
        if row is None:
            return
        company = await _company(db)
    await send_email(row.contact_email, *notices.receipt(row.reference, language, company))


@queue.periodic(cron="17 * * * *")
@queue.task(name="tidy_up", queueing_lock="tidy_up")
async def tidy_up(timestamp: int) -> None:
    """Forget what is no longer needed."""
    now = datetime.now(UTC)
    async with get_sessionmaker().begin() as db:
        await db.execute(delete(UserSession).where(UserSession.expires_at < now))
        await db.execute(delete(AuthToken).where(AuthToken.expires_at < now - timedelta(days=7)))
        await db.execute(text("DELETE FROM rate_limit_counters WHERE window_start < now() - interval '2 days'"))
    await queue.job_manager.delete_old_jobs(nb_hours=24 * 7, include_failed=False)
