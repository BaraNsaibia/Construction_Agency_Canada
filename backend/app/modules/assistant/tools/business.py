"""Agent 5: figures for the whole company. Every query is written here; the model only chooses which one to run."""

from datetime import date, datetime, timedelta
from typing import Annotated, Any, Literal

from pydantic import Field
from sqlalchemy import func, select

from app.core.clock import company_zone, today
from app.core.inputs import Input, Title
from app.modules.analytics import service as analytics
from app.modules.assistant import figures
from app.modules.assistant.toolkit import ADMIN, MANAGERS, ROWS, Context, Nothing, Result, tool
from app.modules.assistant.tools.projects import Commentary, save_report
from app.modules.complaints.models import Complaint
from app.modules.conversations.models import Message
from app.modules.projects.models import Project
from app.modules.projects.schemas import ProjectStatus
from app.modules.requests.models import ServiceRequest
from app.modules.requests.service import OPEN
from app.modules.reservations.models import Reservation
from app.modules.users.models import Client, User


@tool(Nothing, MANAGERS)
async def get_dashboard_statistics(c: Context, x: Nothing) -> Result:
    """The figures of the overview: projects, tasks, late work, requests waiting for our decision (pending_requests),
    coming appointments and open remarks. Administrators see the whole company, project managers their own part."""
    counts = await analytics.counts(c.db, c.actor, await today(c.db))
    return Result(
        facts={name: value for name, value in counts.model_dump().items() if value is not None}, link="office"
    )


class Performance(Input):
    status: list[ProjectStatus] = []
    only_delayed: Annotated[
        bool, Field(description="Only projects past their deadline, behind their calendar or with late tasks")
    ] = False


@tool(Performance, MANAGERS)
async def analyze_project_performance(c: Context, x: Performance) -> Result:
    """Running projects compared: progress against the time that has passed, late tasks and money, the most delayed
    first. Use it for delayed projects. Each row says why the project counts as delayed."""
    rows = await figures.performance(c.db, c.actor, *([Project.status.in_(x.status)] if x.status else []))
    late = [r for r in rows if r["delay_reasons"]]
    chosen = late if x.only_delayed else rows
    link = "officeProjects" + (f"?status={','.join(x.status)}" if x.status else "")
    return Result(
        facts={"projects": len(rows), "delayed_projects": len(late)}, rows=chosen[:ROWS], total=len(chosen), link=link
    )


async def _months(c: Context) -> list[dict[str, Any]]:
    found = await analytics.requests_by_month(c.db, c.actor, await today(c.db))
    return [{"month": m.month.strftime("%Y-%m")} | m.model_dump(exclude={"month"}) for m in found]


@tool(Nothing, ADMIN)
async def get_monthly_requests(c: Context, x: Nothing) -> Result:
    """Requests received, approved and rejected in each of the last twelve months. The month that is running is not
    complete."""
    rows = await _months(c)
    facts = {name: sum(r[name] for r in rows) for name in ("received", "approved", "rejected")}
    return Result(facts=facts, rows=rows, total=len(rows), link="officeRequests")


async def _distribution(c: Context, by: str) -> list[dict[str, Any]]:
    column = Project.status if by == "status" else Project.category
    rows = await c.db.execute(
        select(column, func.count(), func.round(func.avg(Project.progress_pct), 1))
        .where(Project.archived_at.is_(None))
        .group_by(column)
        .order_by(func.count().desc(), column)
    )
    name = "project_status" if by == "status" else "category"
    return [{name: value, "projects": count, "average_progress_pct": mean} for value, count, mean in rows]


class Distribution(Input):
    by: Literal["status", "category"]


@tool(Distribution, ADMIN)
async def get_project_distribution(c: Context, x: Distribution) -> Result:
    """How many projects there are per status or per category, with their average progress."""
    rows = await _distribution(c, x.by)
    return Result(
        facts={"projects": sum(r["projects"] for r in rows)}, rows=rows, total=len(rows), link="officeProjects"
    )


async def _clients(c: Context, first: date, last: date) -> list[dict[str, Any]]:
    """What each client did between two days, the most active first."""
    zone = await company_zone(c.db)
    begin = datetime.combine(first, datetime.min.time(), zone)
    end = datetime.combine(last + timedelta(days=1), datetime.min.time(), zone)
    names = await c.db.execute(
        select(Client.id, User.full_name, Client.company_name, User.id).join(User, User.id == Client.user_id)
    )
    found: dict[int, dict[str, Any]] = {}
    users: dict[int, int] = {}
    for key, name, company, user in names:
        users[user] = key
        found[key] = {"client": name, "client_id": key} | ({"company_name": company} if company else {})
        found[key] |= {"requests": 0, "appointments": 0, "remarks": 0, "messages": 0}
    latest: dict[int, datetime] = {}
    for name, model in {"requests": ServiceRequest, "appointments": Reservation, "remarks": Complaint}.items():
        rows = await c.db.execute(
            select(model.client_id, func.count(), func.max(model.created_at))
            .where(model.client_id.is_not(None), model.created_at >= begin, model.created_at < end)
            .group_by(model.client_id)
        )
        for key, count, at in rows:
            found[key][name] = count
            latest[key] = max(at, latest.get(key, at))
    rows = await c.db.execute(
        select(Message.author_id, func.count(), func.max(Message.created_at))
        .where(Message.author_id.in_(users), Message.created_at >= begin, Message.created_at < end)
        .group_by(Message.author_id)
    )
    for user, count, at in rows:
        key = users[user]
        found[key]["messages"] = count
        latest[key] = max(at, latest.get(key, at))
    waiting = await c.db.execute(
        select(ServiceRequest.client_id, func.count())
        .where(ServiceRequest.client_id.is_not(None), ServiceRequest.status.in_(OPEN))
        .group_by(ServiceRequest.client_id)
    )
    for key, count in waiting:
        found[key]["open_requests"] = count
    for key, at in latest.items():
        found[key]["last_activity"] = at.astimezone(zone).date()

    def activity(row: dict[str, Any]) -> int:
        return row["requests"] + row["appointments"] + row["remarks"] + row["messages"]

    return sorted(found.values(), key=lambda r: (-activity(r), r["client"]))


class ClientActivity(Input):
    days: Annotated[int, Field(ge=7, le=730, description="How many days back from today")] = 90
    only_inactive: Annotated[bool, Field(description="Only clients who did nothing in this time")] = False


@tool(ClientActivity, ADMIN)
async def analyze_client_activity(c: Context, x: ClientActivity) -> Result:
    """What clients did in the last days: requests, appointments, remarks and messages, with the day of their last
    activity. The most active come first."""
    day = await today(c.db)
    rows = await _clients(c, day - timedelta(days=x.days - 1), day)
    quiet = [r for r in rows if "last_activity" not in r]
    chosen = quiet if x.only_inactive else rows
    return Result(
        facts={"clients": len(rows), "active_clients": len(rows) - len(quiet), "inactive_clients": len(quiet)},
        rows=chosen[:ROWS], total=len(chosen), link="officeClients",
    )  # fmt: skip


class BusinessReport(Input):
    title: Title
    commentary: Commentary
    period: figures.Period


@tool(BusinessReport, ADMIN, "ROUTINE")
async def generate_business_report(c: Context, x: BusinessReport) -> Result:
    """Saves an internal management report: the company's figures, requests per month, projects by status and category,
    performance, budgets and client activity. The application adds all figures. Look at them first, so that your
    commentary is based on what the tools returned."""
    day = await today(c.db)
    first, last = figures.period_days(x.period, day)
    counts = await analytics.counts(c.db, c.actor, day)
    clients = [r for r in await _clients(c, first, last) if "last_activity" in r]
    sections = {
        "requests_by_month": await _months(c),
        "by_status": await _distribution(c, "status"),
        "by_category": await _distribution(c, "category"),
        "projects": await figures.performance(c.db, c.actor),
        "budgets": await figures.budgets(c.db, c.actor),
        "client_activity": clients[:ROWS],
    }
    content = {
        "facts": {name: value for name, value in counts.model_dump().items() if value is not None},
        "sections": [{"name": name, "rows": rows} for name, rows in sections.items() if rows],
    }
    notes = ["INTERNAL", "PROJECTION"] if any("cost_at_this_pace" in r for r in sections["budgets"]) else ["INTERNAL"]
    return await save_report(c, "business", x.title, x.commentary, content, notes, first, last)
