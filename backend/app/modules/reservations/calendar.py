"""Which times are free. Pure functions: working hours are in company time, everything else in UTC."""

from collections.abc import Iterable, Iterator
from dataclasses import dataclass
from datetime import UTC, date, datetime, time, timedelta
from zoneinfo import ZoneInfo

STEP = timedelta(minutes=30)
NOTICE = timedelta(hours=24)
HORIZON = timedelta(days=90)

Period = tuple[datetime, datetime]


@dataclass(frozen=True)
class Hours:
    weekday: int  # ISO: Monday is 1
    starts: time
    ends: time


def _company_time(day: date, at: time, zone: ZoneInfo) -> datetime:
    return datetime.combine(day, at, zone).astimezone(UTC)


def open_starts(
    first: date, last: date, hours: Iterable[Hours], busy: Iterable[Period], length: timedelta, zone: ZoneInfo
) -> Iterator[datetime]:
    """Every start between two company days, both included, at which the whole appointment fits."""
    taken, weekly = list(busy), list(hours)
    for offset in range((last - first).days + 1):
        day = first + timedelta(days=offset)
        for h in weekly:
            if h.weekday != day.isoweekday():
                continue
            start, close = _company_time(day, h.starts, zone), _company_time(day, h.ends, zone)
            while start + length <= close:
                if all(start + length <= a or b <= start for a, b in taken):
                    yield start
                start += STEP
