"""Company time. Moments are stored in UTC; working hours and calendar days belong to the company's time zone."""

from datetime import UTC, date, datetime
from zoneinfo import ZoneInfo

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession


def now() -> datetime:
    return datetime.now(UTC)


async def company_zone(db: AsyncSession) -> ZoneInfo:
    return ZoneInfo(await db.scalar(text("SELECT time_zone FROM company_settings")) or "America/Toronto")


async def today(db: AsyncSession) -> date:
    """The company's calendar day."""
    return now().astimezone(await company_zone(db)).date()
