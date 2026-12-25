"""Agent 3: appointments, free times and workload."""

from datetime import date, datetime, timedelta
from itertools import pairwise
from typing import Annotated, Any
from zoneinfo import ZoneInfo

from pydantic import AwareDatetime, Field
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import Range

from app.core.clock import company_zone, today
from app.core.errors import AppError
from app.core.inputs import Input, Note, Place, Reference
from app.core.paging import PageQuery
from app.modules.assistant.figures import share
from app.modules.assistant.toolkit import MANAGERS, ROWS, Context, Preview, Result, pick, tool
from app.modules.clients import service as clients
from app.modules.employees import service as employees
from app.modules.employees.workload import loads, rounded
from app.modules.projects import staff as projects
from app.modules.reservations import service as calendar
from app.modules.reservations import staff as team
from app.modules.reservations.models import AppointmentType, AvailabilityException, Reservation
from app.modules.reservations.schemas import MoveInput, ReservationStatus, StaffReservation, StaffReservationInput
from app.modules.users.models import Employee, User

Kind = Annotated[str, Field(description="Code of the appointment type. An unknown code is answered with the list")]
Start = Annotated[
    AwareDatetime, Field(description="A start that check_availability returned, with its offset from UTC")
]
OfAppointment = Annotated[Reference, Field(description="An appointment reference such as RES-2026-0001")]
TRAVEL = timedelta(minutes=30)


async def kind_of(c: Context, code: str) -> AppointmentType:
    """A wrong code is answered with the right ones, so the model can correct itself."""
    try:
        return await calendar.type_of(c.db, code)
    except AppError as e:
        known = ", ".join(f"{t.code} ({t.name_en}, {t.duration_minutes} min)" for t in await calendar.list_types(c.db))
        raise AppError(422, "VALIDATION_FAILED", f"Choose one of these types: {known}.", {"type": "unknown"}) from e


def local(moment: datetime, zone: ZoneInfo) -> str:
    return moment.astimezone(zone).isoformat(timespec="minutes")


def _type_name(c: Context, row: Any) -> str:
    return row.name_fr if c.language == "fr" else row.name_en


def _appointment(c: Context, r: StaffReservation, zone: ZoneInfo) -> dict[str, Any]:
    found = pick(r, "location", appointment="reference", appointment_status="status", client="client_name",
                 host="host_name", project="project_reference")  # fmt: skip
    asked = {"cancellation_requested": True} if r.cancellation_requested else {}
    return {"start": local(r.start, zone), "end": local(r.end, zone), "type": _type_name(c, r.type)} | found | asked


class FindAppointments(Input):
    start_day: date | None = None
    end_day: date | None = None
    status: list[ReservationStatus] = []
    employee_id: int | None = None
    waiting_for_us: Annotated[bool, Field(description="Only those we still have to confirm or cancel")] = False


@tool(FindAppointments, MANAGERS)
async def get_reservations(c: Context, x: FindAppointments) -> Result:
    """Appointments with clients, by day, status or member of the team."""
    page = await team.list_all(
        c.db, c.actor, PageQuery(page=1, size=ROWS), "", list(x.status), x.employee_id, x.start_day, x.end_day,
        x.waiting_for_us, "start",
    )  # fmt: skip
    zone = await company_zone(c.db)
    link = "officeAppointments?view=list"
    link += f"&status={','.join(x.status)}" if x.status else ""
    link += "&waiting=true" if x.waiting_for_us else ""
    return Result(rows=[_appointment(c, r, zone) for r in page.items], total=page.total, link=link)


class CheckAvailability(Input):
    type: Kind
    start_day: date
    end_day: Annotated[date, Field(description="At most six weeks after the first day")]
    client_id: Annotated[int | None, Field(description="Leaves out times when this client is busy")] = None


async def _free(c: Context, x: CheckAvailability) -> Any:
    await kind_of(c, x.type)
    if x.client_id:
        await clients.get(c.db, c.actor, x.client_id)
    return await team.availability(c.db, c.actor, x.type, x.start_day, x.end_day, x.client_id, None)


@tool(CheckAvailability, MANAGERS)
async def check_availability(c: Context, x: CheckAvailability) -> Result:
    """The times that are really free, per person and day, with the rules clients book under. A project manager sees
    their own calendar. Always check before you propose or create an appointment."""
    found, zone = await _free(c, x), await company_zone(c.db)
    days: dict[tuple[date, int], dict[str, Any]] = {}
    for host in found.hosts:
        for start in host.starts:
            at = start.astimezone(zone)
            row = days.setdefault(
                (at.date(), host.host_id),
                {"day": at.date(), "host": host.host_name, "employee_id": host.host_id, "free_starts": []},
            )
            row["free_starts"].append(local(start, zone))
    rows = [days[key] for key in sorted(days)]
    return Result(
        facts={"duration_minutes": found.duration_minutes, "time_zone": found.time_zone},
        rows=rows[:20], total=len(rows), link="officeAppointments?view=week",
    )  # fmt: skip


class SuggestSchedule(CheckAvailability):
    project: Reference | None = None
    location: Place | None = None


@tool(SuggestSchedule, MANAGERS)
async def suggest_schedule(c: Context, x: SuggestSchedule) -> Result:
    """The best free times for an appointment, with the reasons: the manager of the project first, then site visits at
    the same place on the same day, then times without a gap. Changes nothing."""
    found, zone = await _free(c, x), await company_zone(c.db)
    managers: set[int] = set()
    place = x.location
    if x.project:
        project = await projects.get(c.db, c.actor, x.project)
        managers = {m.employee_id for m in project.members if m.role == "MANAGER"}
        place = place or project.location
    window = Range(
        datetime.combine(x.start_day, datetime.min.time(), zone),
        datetime.combine(x.end_day + timedelta(days=1), datetime.min.time(), zone),
    )
    booked = list(
        await c.db.scalars(
            select(Reservation).where(Reservation.status.in_(calendar.LIVE), Reservation.during.overlaps(window))
        )
    )
    length = timedelta(minutes=found.duration_minutes)
    options = []
    for host in found.hosts:
        own = [r for r in booked if r.host_employee_id == host.host_id]
        for start in host.starts:
            points, reasons = 0.0, []
            if host.host_id in managers:
                points, reasons = 30, ["PROJECT_MANAGER"]
            day = start.astimezone(zone).date()
            same_day = [r for r in own if r.during.lower and r.during.lower.astimezone(zone).date() == day]
            if place and any((r.location or "").strip().lower() == place.strip().lower() for r in same_day):
                points += 20
                reasons.append("SAME_PLACE_SAME_DAY")
            if any(start in (r.during.upper, None) or start + length == r.during.lower for r in same_day):
                points += 10
                reasons.append("NO_GAP")
            points -= (day - x.start_day).days / 2
            options.append((points, start, host, reasons))
    options.sort(key=lambda o: (-o[0], o[1], o[2].host_id))
    chosen: list[dict[str, Any]] = []
    seen: dict[tuple[date, int], int] = {}
    for _, start, host, reasons in options:
        key = (start.astimezone(zone).date(), host.host_id)
        # Two times a day per person leave room for a real choice.
        if len(chosen) == 6 or seen.get(key, 0) == 2:
            continue
        seen[key] = seen.get(key, 0) + 1
        chosen.append(
            {"start": local(start, zone), "host": host.host_name, "employee_id": host.host_id, "reasons": reasons}
        )
    return Result(
        facts={"duration_minutes": found.duration_minutes},
        rows=chosen, total=len(options), link="officeAppointments?view=week", notes=["SUGGESTION"],
    )  # fmt: skip


class MaybeEmployee(Input):
    employee_id: int | None = None


@tool(MaybeEmployee, MANAGERS)
async def get_employee_availability(c: Context, x: MaybeEmployee) -> Result:
    """Planned hours against weekly capacity. Without a person, the whole team with the busiest first. With a person,
    their coming weeks. Use it for questions about workload."""
    if x.employee_id:
        e = await employees.get(c.db, c.actor, x.employee_id)
        facts = pick(e, "job_title", "skills", "open_tasks", "late_tasks", "unplanned_tasks", employee="name",
                     employee_id="id", capacity_hours="weekly_capacity_hours")  # fmt: skip
        rows = [
            {"week_of": w.monday, "planned_hours": w.hours, "load_pct": share(w.hours, e.weekly_capacity_hours)}
            for w in e.weeks
        ]
        return Result(facts=facts, rows=rows, link=f"officeEmployee/{e.id}")
    page = await employees.list_all(c.db, PageQuery(page=1, size=100), "", [], True, "", "name")
    rows = [
        pick(e, "job_title", "open_tasks", "late_tasks", "unplanned_tasks", employee="name", employee_id="id",
             planned_hours="this_week", capacity_hours="weekly_capacity_hours")
        | {"load_pct": share(e.this_week, e.weekly_capacity_hours)}
        for e in page.items
    ]  # fmt: skip
    rows.sort(key=lambda r: -(r["load_pct"] or 0))
    return Result(rows=rows[:ROWS], total=page.total, link="officeEmployees")


class Window(Input):
    start_day: date
    end_day: date


@tool(Window, MANAGERS)
async def find_schedule_conflicts(c: Context, x: Window) -> Result:
    """Conflicts between two days: people with more planned work than their weekly capacity, appointments during closed
    hours or absences, and two appointments at different places without time to travel."""
    if not timedelta(0) <= x.end_day - x.start_day <= timedelta(days=62):
        raise AppError(422, "VALIDATION_FAILED", "Ask for at most two months.", {"end_day": "out_of_range"})
    zone = await company_zone(c.db)
    window = Range(
        datetime.combine(x.start_day, datetime.min.time(), zone),
        datetime.combine(x.end_day + timedelta(days=1), datetime.min.time(), zone),
    )
    query = (
        select(Reservation, User.full_name)
        .join(Employee, Employee.id == Reservation.host_employee_id)
        .join(User, User.id == Employee.user_id)
        .where(Reservation.status.in_(calendar.LIVE), Reservation.during.overlaps(window))
    )
    if c.actor.role != "ADMIN":
        query = query.where(Reservation.host_employee_id == c.actor.employee_id)
    booked = sorted((await c.db.execute(query)).all(), key=lambda r: (r[0].host_employee_id, r[0].during.lower))
    closed = list(
        await c.db.scalars(select(AvailabilityException).where(AvailabilityException.during.overlaps(window)))
    )
    rows: list[dict[str, Any]] = []
    for r, host in booked:
        about = {"host": host, "appointment": r.reference, "start": local(r.during.lower, zone)}
        for closure in closed:
            if closure.employee_id not in (None, r.host_employee_id):
                continue
            if closure.during.lower < r.during.upper and r.during.lower < closure.during.upper:
                rows.append({"conflict": "CLOSED"} | about | {"closed_for": closure.reason})
    for (one, host), (other, _) in pairwise(booked):
        apart = other.during.lower - one.during.upper
        elsewhere = one.location and other.location and one.location.lower() != other.location.lower()
        if one.host_employee_id == other.host_employee_id and elsewhere and apart < TRAVEL:
            rows.append(
                {"conflict": "NO_TIME_TO_TRAVEL", "host": host, "appointment": other.reference,
                 "start": local(other.during.lower, zone), "previous_appointment": one.reference}
            )  # fmt: skip
    page = await employees.list_all(c.db, PageQuery(page=1, size=100), "", [], True, "", "name")
    busy = await loads(c.db, [e.id for e in page.items], await today(c.db))
    for e in page.items:
        for week, hours in sorted(busy[e.id].weeks.items()):
            if hours > e.weekly_capacity_hours and week <= x.end_day and week + timedelta(days=6) >= x.start_day:
                rows.append(
                    {"conflict": "TOO_MUCH_WORK", "employee": e.name, "employee_id": e.id, "week_of": week,
                     "planned_hours": rounded(hours), "capacity_hours": e.weekly_capacity_hours}
                )  # fmt: skip
    return Result(rows=rows[:ROWS], total=len(rows), link="officeAppointments?view=week")


class FindClients(Input):
    query: Annotated[str, Field(min_length=1, max_length=100, description="Part of a name or company")]


@tool(FindClients, MANAGERS)
async def find_clients(c: Context, x: FindClients) -> Result:
    """Finds a client's number by name or company, for the other tools."""
    page = await clients.list_all(c.db, c.actor, PageQuery(page=1, size=10), x.query, None, None, "name")
    rows = [
        pick(r, "company_name", "active_projects", "open_requests", client="name", client_id="id") for r in page.items
    ]
    return Result(rows=rows, total=page.total, link=f"officeClients?q={x.query}")


class NewAppointment(Input):
    client_id: int
    type: Kind
    start: Start
    employee_id: Annotated[int, Field(description="Who receives the client")]
    project: Reference | None = None
    location: Place | None = None


@tool(NewAppointment, MANAGERS, "ROUTINE")
async def create_appointment(c: Context, x: NewAppointment) -> Result:
    """Holds a free time for a client, waiting for somebody on the team to confirm it. The client is told only when it
    is confirmed. The time is checked again; if it is taken, nothing is booked. Use it only when the user asked for the
    appointment."""
    await kind_of(c, x.type)
    client = await clients.get(c.db, c.actor, x.client_id)
    if c.actor.role != "ADMIN" and x.employee_id != c.actor.employee_id:
        raise AppError(403, "NOT_ALLOWED", "A project manager can only book appointments in their own calendar.")
    data = StaffReservationInput(
        client_id=x.client_id, type=x.type, start=x.start, host_id=x.employee_id, project=x.project, location=x.location
    )
    reference = await team.create(c.db, c.actor, data, "PENDING")
    made = await team.get(c.db, c.actor, reference)
    facts = _appointment(c, made, await company_zone(c.db)) | {"client": client.name}
    return Result(facts=facts, link=f"officeAppointments?view=list&q={reference}")


class MoveAppointment(Input):
    appointment: OfAppointment
    start: Start
    employee_id: Annotated[int | None, Field(description="Only to give it to somebody else")] = None
    message: Annotated[Note | None, Field(description="What the client is told, in their language")] = None


async def _move(c: Context, x: MoveAppointment) -> Preview:
    r = await team.get(c.db, c.actor, x.appointment)
    if "move" not in r.actions:
        raise AppError(409, "STATUS_REFUSED", "The appointment cannot take this step from its current status.")
    zone = await company_zone(c.db)
    host = x.employee_id or r.host_id
    day = x.start.astimezone(zone).date()
    free = await team.availability(c.db, c.actor, r.type.code, day, day, None, x.appointment)
    options = {h.host_id: h for h in free.hosts}
    if host not in options or x.start not in options[host].starts:
        raise AppError(409, "SLOT_TAKEN", "This time is not free. Check the availability first.")
    changes = [{"field": "start", "before": local(r.start, zone), "after": local(x.start, zone)}]
    if host != r.host_id:
        changes.append({"field": "host", "before": r.host_name, "after": options[host].host_name})
    if x.message:
        changes.append({"field": "message", "before": None, "after": x.message})
    return Preview(
        title=f"{_type_name(c, r.type)}, {r.client_name}", reference=r.reference, changes=changes,
        link=f"officeAppointments?view=list&q={r.reference}",
    )  # fmt: skip


@tool(MoveAppointment, MANAGERS, "APPROVAL", _move)
async def update_appointment(c: Context, x: MoveAppointment) -> Result:
    """Asks an administrator to move an appointment to another free time or person. When they approve, the time is
    checked again and the client is told."""
    data = MoveInput(start=x.start, host_id=x.employee_id, message=x.message)
    reference = await team.move(c.db, c.actor, x.appointment, data)
    made = await team.get(c.db, c.actor, reference)
    return Result(
        facts=_appointment(c, made, await company_zone(c.db)) | {"moved_from": x.appointment},
        link=f"officeAppointments?view=list&q={reference}",
    )
