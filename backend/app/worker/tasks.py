"""Jobs run by the worker process."""

from datetime import UTC, datetime, timedelta

from procrastinate import RetryStrategy
from sqlalchemy import delete, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.clock import company_zone
from app.core.config import get_settings
from app.core.db import get_sessionmaker
from app.modules.auth import tokens
from app.modules.auth.emails import Kind, compose
from app.modules.auth.models import AuthToken, UserSession
from app.modules.building import imports
from app.modules.notifications import emails as notices
from app.modules.notifications.models import Notification
from app.modules.requests.models import ServiceRequest
from app.modules.reservations.models import AppointmentType
from app.modules.users.models import User
from app.worker.mailer import send_email
from app.worker.queue import queue


@queue.task(name="account_email", retry=RetryStrategy(max_attempts=6, exponential_wait=5))
async def account_email(user_id: int, kind: Kind) -> None:
    """The link is created here, not when the job is queued, so it is never stored in readable form."""
    async with get_sessionmaker()() as db:
        user = await db.scalar(select(User).where(User.id == user_id, User.is_active))
        if user is None or (kind == "VERIFY_EMAIL" and user.email_verified_at):
            return
        token = await tokens.issue(db, user.id, kind) if kind in tokens.LIFETIME else None
        company = await _company(db)
        await db.commit()
        subject, body = compose(kind, user.language, user.full_name, company, get_settings().public_url, token)
        await send_email(user.email, subject, body)


async def _company(db: AsyncSession) -> str:
    return await db.scalar(text("SELECT name FROM company_settings")) or "Corbel"


@queue.task(name="notice_email", retry=RetryStrategy(max_attempts=6, exponential_wait=5))
async def notice_email(notification_id: int) -> None:
    async with get_sessionmaker()() as db:
        row = (
            await db.execute(
                select(Notification, User)
                .join(User, User.id == Notification.user_id)
                .where(Notification.id == notification_id, User.is_active)
            )
        ).one_or_none()
        # A message that was already read needs no email.
        if row is None or (row[0].kind == "MESSAGE" and row[0].read_at):
            return
        notice, user = row
        params = dict(notice.params)
        if "type" in params:
            name = AppointmentType.name_fr if user.language == "fr" else AppointmentType.name_en
            params["type"] = await db.scalar(select(name).where(AppointmentType.code == params["type"])) or ""
        staff = user.role.code != "CLIENT"
        path = notices.page(notice.entity_type, params.get("reference"), user.language, staff)
        link = path and get_settings().public_url.rstrip("/") + path
        zone, company = await company_zone(db), await _company(db)
    subject, body = notices.compose(notice.kind, params, user.language, user.full_name, company, link, zone)
    await send_email(user.email, subject, body)


@queue.task(name="visitor_receipt", retry=RetryStrategy(max_attempts=6, exponential_wait=5))
async def visitor_receipt(request_id: int, language: str) -> None:
    """Goes to an address nobody has confirmed, so it repeats nothing that was typed into the form."""
    async with get_sessionmaker()() as db:
        row = await db.get(ServiceRequest, request_id)
        if row is None:
            return
        company = await _company(db)
    subject, body = notices.VISITOR_RECEIPT[language]
    link = get_settings().public_url.rstrip("/") + ("/fr/inscription" if language == "fr" else "/register")
    await send_email(
        row.contact_email,
        subject.format(reference=row.reference),
        body.format(company=company, reference=row.reference, link=link),
    )


@queue.periodic(cron="5 * * * *")
@queue.task(name="deadline_notices", queueing_lock="deadline_notices")
async def deadline_notices(timestamp: int) -> None:
    """Every hour of the working day. Each deadline is announced once, whichever run finds it first."""
    from app.modules.tasks.service import announce_deadlines

    async with get_sessionmaker().begin() as db:
        if 7 <= datetime.now(await company_zone(db)).hour < 19:
            await announce_deadlines(db)


@queue.task(name="convert_model", queue="models")
async def convert_model(model_id: int) -> None:
    """Turns an IFC file into a model the browser can show."""
    async with get_sessionmaker()() as db:
        await imports.convert(db, model_id)


@queue.periodic(cron="17 * * * *")
@queue.task(name="tidy_up", queueing_lock="tidy_up")
async def tidy_up(timestamp: int) -> None:
    """Forget what is no longer needed."""
    from app.modules.assistant.actions import expire

    now = datetime.now(UTC)
    async with get_sessionmaker().begin() as db:
        await expire(db)
        await db.execute(delete(UserSession).where(UserSession.expires_at < now))
        await db.execute(delete(AuthToken).where(AuthToken.expires_at < now - timedelta(days=7)))
        await db.execute(text("DELETE FROM rate_limit_counters WHERE window_start < now() - interval '2 days'"))
        # A conversion that was cut off, for example by a restart, must not look busy for ever.
        await db.execute(
            text(
                "UPDATE building_models SET status = 'FAILED', report = '{\"problem\": \"NOT_CONVERTED\"}' "
                "WHERE status = 'CONVERTING' AND created_at < now() - interval '3 hours'"
            )
        )
        today = datetime.now(await company_zone(db)).date()
        await db.execute(
            text("UPDATE quotations SET status = 'EXPIRED' WHERE status = 'ISSUED' AND valid_until < :today"),
            {"today": today},
        )
        await db.execute(
            text(
                "UPDATE reservations SET status = 'COMPLETED' "
                "WHERE status = 'CONFIRMED' AND cancellation_requested_at IS NULL AND upper(during) < now()"
            )
        )
    await queue.job_manager.delete_old_jobs(nb_hours=24 * 7, include_failed=False)
