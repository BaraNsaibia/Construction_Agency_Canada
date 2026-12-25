"""How much planned work each person has, week by week."""

from collections import defaultdict
from collections.abc import Iterable
from dataclasses import dataclass, field
from datetime import date, timedelta
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.projects.models import Project, Task

TENTH = Decimal("0.1")


@dataclass
class Load:
    weeks: dict[date, Decimal] = field(default_factory=lambda: defaultdict(Decimal))
    unplanned: int = 0


def monday(day: date) -> date:
    return day - timedelta(days=day.weekday())


def spread(hours: Decimal, start: date | None, deadline: date, today: date) -> dict[date, Decimal]:
    """Hours per week, equal on every working day that is left. Late work is due now."""
    first = max(today, start or today)
    days = [first + timedelta(days=n) for n in range(max(0, (deadline - first).days) + 1)]
    working = [d for d in days if d.weekday() < 5] or [first]
    weeks: dict[date, Decimal] = defaultdict(Decimal)
    for day in working:
        weeks[monday(day)] += hours / len(working)
    return weeks


async def loads(db: AsyncSession, employees: Iterable[int], today: date) -> dict[int, Load]:
    found: dict[int, Load] = defaultdict(Load)
    rows = await db.execute(
        select(Task.assignee_id, Task.estimated_hours, Task.completion_pct, Task.start_date, Task.deadline)
        .join(Project, Project.id == Task.project_id)
        .where(
            Task.assignee_id.in_(employees),
            Task.status != "COMPLETED",
            Project.archived_at.is_(None),
            Project.status.not_in(("CANCELLED", "COMPLETED", "ON_HOLD")),
        )
    )
    for employee, hours, percent, start, deadline in rows:
        if hours is None or deadline is None:
            found[employee].unplanned += 1
            continue
        for week, part in spread(hours * (100 - percent) / 100, start, deadline, today).items():
            found[employee].weeks[week] += part
    return found


def rounded(value: Decimal) -> Decimal:
    return value.quantize(TENTH)
