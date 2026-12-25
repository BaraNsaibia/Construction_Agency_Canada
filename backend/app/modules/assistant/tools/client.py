"""Agent 2: what a client may ask. No tool takes a client: they all belong to whoever is signed in.

What a client wants to send is only prepared here. It is sent when they press the button under the summary."""

from datetime import date, datetime
from decimal import Decimal
from typing import Annotated, Any

from pydantic import AwareDatetime, Field
from sqlalchemy import select

from app.core.clock import company_zone, today
from app.core.errors import AppError
from app.core.inputs import Body, Input, Name, Note, Place, Reference, Title
from app.modules.assistant.toolkit import CLIENT, ROWS, Context, Nothing, Preview, Result, pick, tool
from app.modules.assistant.tools.schedule import kind_of, local
from app.modules.catalog import service as catalog
from app.modules.catalog.schemas import ServiceRow
from app.modules.complaints import service as complaints
from app.modules.complaints.schemas import ComplaintCategory, ComplaintInput
from app.modules.projects import service as projects
from app.modules.requests import service as requests
from app.modules.requests.schemas import RequestInput
from app.modules.reservations import service as calendar
from app.modules.reservations.schemas import ReservationInput
from app.modules.users.models import Client, User

OfProject = Annotated[Reference, Field(description="One of their projects, such as PRJ-2026-0001")]


def _named(c: Context, row: Any) -> str:
    return row.name_fr if c.language == "fr" else row.name_en


async def _services(c: Context) -> list[ServiceRow]:
    return [s for s in await catalog.list_services(c.db) if s.is_active]


@tool(Nothing, CLIENT)
async def get_services(c: Context, x: Nothing) -> Result:
    """The services the company offers, with the code each one has in a request."""
    rows = []
    for s in await _services(c):
        text = s.summary_fr if c.language == "fr" else s.summary_en
        rows.append({"service": _named(c, s), "service_code": s.code} | ({"description": text} if text else {}))
    return Result(rows=rows, total=len(rows), link="requestNew")


class MyProject(Input):
    project: Annotated[OfProject | None, Field(description="Leave it out to list all their projects")] = None


@tool(MyProject, CLIENT)
async def get_client_projects(c: Context, x: MyProject) -> Result:
    """The projects of this client: status, progress and dates. With a reference, also the milestones, the latest news
    and who manages it."""
    if x.project is None:
        rows = [
            pick(p, "location", "progress_pct", "start_date", "deadline", project="reference", project_title="title",
                 project_status="status")
            for p in await projects.list_for_client(c.db, c.actor)
        ]  # fmt: skip
        return Result(rows=rows[:ROWS], total=len(rows), link="projects")
    p = await projects.get_for_client(c.db, c.actor, x.project)
    facts = pick(p, "location", "progress_pct", "start_date", "deadline", project="reference", project_title="title",
                 project_status="status", manager="manager_name")  # fmt: skip
    if p.updates:
        facts["news"] = [f"{u.released_at.date()}: {u.title}. {u.body}" for u in p.updates[:3]]
    rows = [pick(m, "reached_on", milestone="title", deadline="due_on") for m in p.milestones]
    return Result(facts=facts, rows=rows, total=len(rows), link=f"myProject/{x.project}")


class MyRequest(Input):
    request: Annotated[Reference | None, Field(description="Leave it out to list all their requests")] = None


@tool(MyRequest, CLIENT)
async def get_request_status(c: Context, x: MyRequest) -> Result:
    """The requests of this client and where they stand. With a reference, every step with our message, and the
    quotations."""
    names = {s.code: _named(c, s) for s in await catalog.list_services(c.db)}
    if x.request is None:
        rows = [
            pick(r, "location", request="reference", request_status="status", received="created_at")
            | {"service": names[r.service_code]}
            | ({"quotation_waiting": True} if r.quotation_waiting else {})
            for r in await requests.list_for_client(c.db, c.actor)
        ]
        return Result(rows=rows[:ROWS], total=len(rows), link="requests")
    r = await requests.get_for_client(c.db, c.actor, x.request)
    facts = pick(r, "location", request="reference", request_status="status", project="project_reference")
    facts["service"] = names[r.service_code]
    if r.quotations:
        facts["quotations"] = [f"{q.reference}: {q.status}" for q in r.quotations]
    rows = [pick(s, "message", request_status="status", received="created_at") for s in r.history]
    return Result(facts=facts, rows=rows, total=len(rows), link=f"request/{x.request}")


@tool(Nothing, CLIENT)
async def get_client_appointments(c: Context, x: Nothing) -> Result:
    """The appointments of this client, the latest first, with their status."""
    zone = await company_zone(c.db)
    rows = [
        {"start": local(r.start, zone), "type": _named(c, r.type)}
        | pick(r, "host", "location", appointment="reference", appointment_status="status", project="project_reference")
        for r in await calendar.list_for_client(c.db, c.actor)
    ]
    return Result(rows=rows[:ROWS], total=len(rows), link="appointments")


@tool(Nothing, CLIENT)
async def get_client_remarks(c: Context, x: Nothing) -> Result:
    """The remarks and complaints this client sent, and where they stand."""
    rows = [
        pick(r, "subject", "category", remark="reference", remark_status="status", project="project_reference",
             received="created_at")
        for r in await complaints.list_for_client(c.db, c.actor)
    ]  # fmt: skip
    return Result(rows=rows[:ROWS], total=len(rows), link="remarks")


Kind = Annotated[str, Field(description="Code of the appointment type. An unknown code is answered with the list")]


class FreeTimes(Input):
    type: Kind
    start_day: date
    end_day: Annotated[date, Field(description="At most six weeks after the first day")]


@tool(FreeTimes, CLIENT)
async def get_available_appointments(c: Context, x: FreeTimes) -> Result:
    """The times that are really free for an appointment, per day. Always look here before you propose a time."""
    await kind_of(c, x.type)
    found = await calendar.availability(c.db, c.actor, x.type, x.start_day, x.end_day, None)
    zone = await company_zone(c.db)
    days: dict[date, list[str]] = {}
    for start in found.starts:
        days.setdefault(start.astimezone(zone).date(), []).append(local(start, zone))
    rows = [{"day": day, "free_starts": starts} for day, starts in sorted(days.items())]
    return Result(
        facts={"duration_minutes": found.duration_minutes, "time_zone": found.time_zone},
        rows=rows[:20], total=len(rows), link="appointmentNew",
    )  # fmt: skip


def _shown(values: dict[str, Any]) -> list[dict[str, Any]]:
    return [{"field": name, "before": None, "after": value} for name, value in values.items() if value is not None]


class NewRequest(Input):
    service: Annotated[str, Field(description="Code from get_services", pattern=r"^[a-z-]{1,40}$")]
    location: Annotated[Place, Field(description="Where the work would be")]
    description: Annotated[Body, Field(description="What they want built or changed, in their own words")]
    construction_type: Name | None = None
    estimated_budget: Annotated[Decimal | None, Field(ge=0, max_digits=12, decimal_places=2)] = None
    desired_start: date | None = None
    additional_requirements: Body | None = None


async def _asking(c: Context, x: NewRequest) -> Preview:
    service = next((s for s in await _services(c) if s.code == x.service), None)
    if service is None:
        raise AppError(422, "VALIDATION_FAILED", "Take a code from get_services.", {"service": "unknown"})
    if x.desired_start and x.desired_start < await today(c.db):
        raise AppError(422, "VALIDATION_FAILED", "This day has passed.", {"desired_start": "in_the_past"})
    lines = {"service": _named(c, service)} | x.model_dump(exclude={"service"})
    return Preview(title=x.location, changes=_shown(lines))


@tool(NewRequest, CLIENT, "ROUTINE", _asking)
async def create_service_request(c: Context, x: NewRequest) -> Result:
    """Prepares a request for a service. The client sees a summary and sends it with a button; until then nothing is
    sent. Ask for what is missing first: the service, the place and what they want. Leave out what they did not say."""
    name, phone = (
        await c.db.execute(
            select(User.full_name, Client.phone)
            .join(Client, Client.user_id == User.id)
            .where(Client.id == c.actor.client_id)
        )
    ).one()
    data = RequestInput(contact_name=name, contact_phone=phone, **x.model_dump())
    reference = await requests.create_for_client(c.db, c.actor, data)
    return Result(facts={"request": reference, "request_status": "NEW"}, link=f"request/{reference}")


class NewRemark(Input):
    category: Annotated[ComplaintCategory, Field(description="Choose the one that fits what they wrote")]
    subject: Title
    description: Annotated[Body, Field(description="What happened, in their own words")]
    project: OfProject | None = None


async def _remarking(c: Context, x: NewRemark) -> Preview:
    lines = x.model_dump(exclude={"subject", "project"})
    if x.project:
        lines["project"] = (await projects.get_for_client(c.db, c.actor, x.project)).title
    return Preview(title=x.subject, changes=_shown(lines))


@tool(NewRemark, CLIENT, "ROUTINE", _remarking)
async def create_complaint(c: Context, x: NewRemark) -> Result:
    """Prepares a remark or complaint in the right category. The client sees a summary and sends it with a button;
    until then nothing is sent."""
    reference = await complaints.create(c.db, c.actor, ComplaintInput(**x.model_dump()))
    return Result(facts={"remark": reference, "remark_status": "NEW"}, link=f"remark/{reference}")


class NewReservation(Input):
    type: Kind
    start: Annotated[AwareDatetime, Field(description="A start that get_available_appointments returned")]
    project: OfProject | None = None
    location: Place | None = None
    note: Annotated[Note | None, Field(description="What they want to talk about")] = None


async def _booking(c: Context, x: NewReservation) -> Preview:
    kind = await kind_of(c, x.type)
    zone = await company_zone(c.db)
    start: datetime = x.start.astimezone(zone)
    free = await calendar.availability(c.db, c.actor, x.type, start.date(), start.date(), None)
    if x.start not in free.starts:
        raise AppError(409, "SLOT_TAKEN", "This time is not free. Look at the free times first.")
    lines: dict[str, Any] = {"start": local(x.start, zone), "duration_minutes": kind.duration_minutes}
    if x.project:
        project = await projects.get_for_client(c.db, c.actor, x.project)
        lines |= {"project": project.title, "location": x.location or project.location}
    return Preview(
        title=_named(c, kind), changes=_shown(lines | x.model_dump(include={"location", "note"}, exclude_none=True))
    )


@tool(NewReservation, CLIENT, "ROUTINE", _booking)
async def create_reservation(c: Context, x: NewReservation) -> Result:
    """Prepares an appointment at a free time. The client sees a summary and sends it with a button; until then nothing
    is reserved. Afterwards the team still confirms the appointment."""
    reference = await calendar.create(c.db, c.actor, ReservationInput(**x.model_dump()))
    return Result(facts={"appointment": reference, "appointment_status": "PENDING"}, link="appointments")
