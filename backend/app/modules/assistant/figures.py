"""The arithmetic behind the assistants' answers and reports. Every figure is computed here, never by the model."""

from datetime import date, datetime, timedelta
from decimal import Decimal
from typing import Any, Literal

from sqlalchemy import ColumnElement, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.clock import company_zone, today
from app.modules.analytics.service import elapsed
from app.modules.auth.actor import Actor
from app.modules.projects import staff as projects
from app.modules.projects.models import CostEntry, Milestone, ProgressRecord, Project, ProjectUpdate, Task
from app.modules.projects.policy import managed_by, visible_to
from app.modules.tasks import reading as tasks
from app.modules.tasks.schemas import TaskRow

Period = Literal["today", "this_week", "last_week", "this_month"]
RUNNING = ("PLANNING", "APPROVED", "IN_PROGRESS", "ON_HOLD")
ENDED = ("COMPLETED", "CANCELLED")
TENTH = Decimal("0.1")
# Points of progress behind the calendar from which a project counts as delayed.
BEHIND = Decimal(10)
# Below this, dividing by the progress says more about chance than about the project.
ENOUGH_PROGRESS = Decimal(10)


def share(part: Decimal, whole: Decimal) -> Decimal | None:
    return (100 * part / whole).quantize(TENTH) if whole else None


def period_days(period: Period, day: date) -> tuple[date, date]:
    """First and last day. A period that is still running ends today."""
    monday = day - timedelta(days=day.weekday())
    return {
        "today": (day, day),
        "this_week": (monday, day),
        "last_week": (monday - timedelta(days=7), monday - timedelta(days=1)),
        "this_month": (day.replace(day=1), day),
    }[period]


def task(row: TaskRow, day: date) -> dict[str, Any]:
    found: dict[str, Any] = {
        "task_id": row.id,
        "task": row.name,
        "project": row.project_reference,
        "project_title": row.project_title,
        "task_status": row.status,
        "priority": row.priority,
        "assignee": row.assignee_name,
        "deadline": row.deadline,
        "completion_pct": row.completion_pct,
    }
    if row.is_late and row.deadline:
        found["days_late"] = (day - row.deadline).days
    if row.blocked_reason:
        found["blocked_reason"] = row.blocked_reason
    return found


def open_tasks() -> ColumnElement[bool]:
    """Unfinished work that somebody should still do."""
    return (
        (Task.status != "COMPLETED")
        & Project.archived_at.is_(None)
        & Project.status.not_in(("COMPLETED", "CANCELLED", "ON_HOLD"))
    )


async def performance(db: AsyncSession, actor: Actor, *where: ColumnElement[bool]) -> list[dict[str, Any]]:
    """Running projects: progress against the calendar, late work and money. The most delayed come first."""
    day = await today(db)
    late = select(func.count()).where(Task.project_id == Project.id, tasks.late(day)).correlate(Project)
    spent = select(func.coalesce(func.sum(CostEntry.amount), 0)).where(CostEntry.project_id == Project.id)
    rows = await db.execute(
        select(Project, late.scalar_subquery(), spent.correlate(Project).scalar_subquery(), managed_by(actor))
        .where(visible_to(actor), Project.archived_at.is_(None), Project.status.in_(RUNNING), *where)
        .order_by(Project.id)
    )
    found = []
    for p, overdue, cost, manages in rows:
        time_pct = elapsed(p.start_date, p.deadline, day)
        behind = max(time_pct - p.progress_pct, Decimal(0)).quantize(TENTH) if time_pct is not None else None
        past = (day - p.deadline).days if p.deadline and p.deadline < day else 0
        reasons = [
            name
            for name, applies in (
                ("PAST_DEADLINE", past > 0),
                ("BEHIND_CALENDAR", behind is not None and behind >= BEHIND),
                ("LATE_TASKS", overdue > 0),
            )
            if applies
        ]
        row = {
            "project": p.reference, "project_title": p.title, "project_status": p.status,
            "progress_pct": p.progress_pct, "time_pct": time_pct, "behind_points": behind, "deadline": p.deadline,
            "days_past_deadline": past or None, "overdue_tasks": overdue, "delay_reasons": reasons,
        }  # fmt: skip
        if manages and p.budget is not None:
            row |= {"budget": p.budget, "spent": cost}
        found.append({key: value for key, value in row.items() if value is not None})
    return sorted(
        found, key=lambda r: (-r.get("days_past_deadline", 0), -r.get("behind_points", 0), -r["overdue_tasks"])
    )


async def budgets(db: AsyncSession, actor: Actor, reference: str | None = None) -> list[dict[str, Any]]:
    """Budget against recorded costs, for the projects this person runs. The highest share spent comes first."""
    total = func.coalesce(func.sum(CostEntry.amount), 0)
    query = (
        select(Project, total)
        .outerjoin(CostEntry, CostEntry.project_id == Project.id)
        .where(managed_by(actor), Project.archived_at.is_(None))
        .group_by(Project.id)
    )
    if reference:
        query = query.where(Project.reference == reference)
    found = []
    for p, spent in await db.execute(query):
        row: dict[str, Any] = {
            "project": p.reference, "project_title": p.title, "project_status": p.status,
            "progress_pct": p.progress_pct, "spent": spent,
        }  # fmt: skip
        if p.budget is None:
            found.append(row | {"budget_state": "NO_BUDGET"})
            continue
        row |= {"budget": p.budget, "spent_pct": share(spent, p.budget), "remaining": p.budget - spent}
        state = "OVER" if spent > p.budget else "WITHIN"
        if p.status not in ENDED and p.progress_pct >= ENOUGH_PROGRESS and spent > 0:
            row["cost_at_this_pace"] = (100 * spent / p.progress_pct).quantize(Decimal("0.01"))
            if state == "WITHIN" and row["cost_at_this_pace"] > p.budget:
                state = "AT_RISK"
        found.append(row | {"budget_state": state})
    return sorted(found, key=lambda r: -(r.get("spent_pct") or 0))


def _planned_end(start: date | None, progress: Decimal, day: date) -> date | None:
    """When it would end if the rest took as long as the part that is done. A projection, not a plan."""
    if not start or start >= day or not ENOUGH_PROGRESS <= progress < 100:
        return None
    return start + timedelta(days=round(float((day - start).days * 100 / progress)))


async def progress(db: AsyncSession, actor: Actor, reference: str) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    """How one project stands, and every problem in its plan."""
    day = await today(db)
    project = await projects.get(db, actor, reference)
    plan = await tasks.schedule(db, actor, reference)
    time_pct = elapsed(project.start_date, project.deadline, day)
    facts = {
        "project": project.reference, "project_title": project.title, "project_status": project.status,
        "progress_pct": project.progress_pct, "time_pct": time_pct, "start_date": project.start_date,
        "deadline": project.deadline, "tasks": len(plan.tasks), "open_tasks": project.open_tasks,
        "overdue_tasks": project.overdue_tasks,
        "end_at_this_pace": _planned_end(project.start_date, project.progress_pct, day),
    }  # fmt: skip
    if time_pct is not None:
        facts["behind_points"] = max(time_pct - project.progress_pct, Decimal(0)).quantize(TENTH)

    by_id = {t.id: t for t in plan.tasks}
    problems: list[dict[str, Any]] = []
    for t in plan.tasks:
        if t.status == "COMPLETED":
            continue
        about = {"task_id": t.id, "task": t.name, "assignee": t.assignee_name, "deadline": t.deadline}

        def add(problem: str, about: dict[str, Any] = about, **more: Any) -> None:
            problems.append({"problem": problem} | about | more)

        if t.is_late and t.deadline:
            add("LATE", days_late=(day - t.deadline).days)
        if t.status == "BLOCKED":
            add("BLOCKED", blocked_reason=t.blocked_reason)
        for before in (by_id[key] for key in t.predecessors if by_id[key].status != "COMPLETED"):
            if t.start_date and before.deadline and t.start_date <= before.deadline:
                add("STARTS_TOO_EARLY", waits_for=before.name, waits_for_id=before.id)
            elif before.is_late:
                add("WAITS_FOR_LATE_TASK", waits_for=before.name, waits_for_id=before.id)
        if t.deadline and project.deadline and t.deadline > project.deadline:
            add("AFTER_PROJECT_DEADLINE")
        if t.assignee_id is None and (t.start_date or t.deadline or day) <= day + timedelta(days=14):
            add("NOBODY_ASSIGNED")
        if t.deadline is None:
            add("NO_DEADLINE")
    problems += [
        {"problem": "MILESTONE_MISSED", "milestone": m.title, "deadline": m.due_on, "days_late": (day - m.due_on).days}
        for m in project.milestones
        if m.reached_on is None and m.due_on < day
    ]
    return {key: value for key, value in facts.items() if value is not None}, problems


async def project_report(db: AsyncSession, actor: Actor, reference: str, first: date, last: date) -> dict[str, Any]:
    """What happened on one project between two days, and how it stands."""
    facts, problems = await progress(db, actor, reference)
    day, zone = await today(db), await company_zone(db)
    begin = datetime.combine(first, datetime.min.time(), zone)
    end = datetime.combine(last + timedelta(days=1), datetime.min.time(), zone)
    key = await db.scalar(select(Project.id).where(Project.reference == reference))
    of_project = Task.project_id == key
    done = await tasks.rows_of(db, actor, of_project & Task.completed_on.between(first, last))
    soon = await tasks.rows_of(
        db, actor, of_project & (Task.status != "COMPLETED") & Task.deadline.between(day, day + timedelta(days=7))
    )
    before = await db.scalar(
        select(ProgressRecord.progress_pct)
        .where(ProgressRecord.project_id == key, ProgressRecord.created_at < begin)
        .order_by(ProgressRecord.id.desc())
        .limit(1)
    )
    if before is not None:
        facts["progress_before_pct"] = before
    reached = await db.execute(
        select(Milestone.title, Milestone.reached_on).where(
            Milestone.project_id == key, Milestone.reached_on.between(first, last)
        )
    )
    news = await db.execute(
        select(ProjectUpdate.title, ProjectUpdate.created_at)
        .where(ProjectUpdate.project_id == key, ProjectUpdate.created_at >= begin, ProjectUpdate.created_at < end)
        .order_by(ProjectUpdate.id)
    )
    sections = {
        "completed_tasks": [task(t, day) for t in done],
        "problems": problems,
        "due_soon": [task(t, day) for t in soon],
        "milestones_reached": [{"milestone": title, "reached_on": on} for title, on in reached],
        "news": [{"news": title, "written_on": at.astimezone(zone).date()} for title, at in news],
    }
    if money := await budgets(db, actor, reference):
        spent = await db.scalar(
            select(func.coalesce(func.sum(CostEntry.amount), 0)).where(
                CostEntry.project_id == key, CostEntry.incurred_on.between(first, last)
            )
        )
        facts |= {name: money[0][name] for name in ("budget", "spent", "remaining") if name in money[0]}
        facts["spent_in_period"] = spent
    return {"facts": facts, "sections": [{"name": name, "rows": rows} for name, rows in sections.items() if rows]}


async def all_projects_report(db: AsyncSession, actor: Actor, first: date, last: date) -> dict[str, Any]:
    """The same for everything this person can see, one line per project."""
    day = await today(db)
    mine = Project.archived_at.is_(None)
    done = await tasks.rows_of(db, actor, mine & Task.completed_on.between(first, last))
    late = await tasks.rows_of(db, actor, open_tasks() & tasks.late(day))
    soon = await tasks.rows_of(db, actor, open_tasks() & Task.deadline.between(day, day + timedelta(days=7)))
    running = await performance(db, actor)
    sections = {
        "projects": running,
        "completed_tasks": [task(t, day) for t in done],
        "late_tasks": sorted((task(t, day) for t in late), key=lambda t: -t["days_late"]),
        "due_soon": [task(t, day) for t in soon],
    }
    return {
        "facts": {
            "projects": len(running),
            "delayed_projects": sum(bool(p["delay_reasons"]) for p in running),
            "completed_tasks": len(done),
            "overdue_tasks": len(late),
            "due_soon": len(soon),
        },
        "sections": [{"name": name, "rows": rows} for name, rows in sections.items() if rows],
    }
