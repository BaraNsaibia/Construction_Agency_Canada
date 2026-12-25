"""Appointments, remarks, messages, updates and files of the demonstration client. Days count from today."""

import hashlib
import shutil
from datetime import UTC, date, datetime, time, timedelta
from pathlib import Path
from typing import Any, NamedTuple
from zoneinfo import ZoneInfo

from sqlalchemy import text
from sqlalchemy.dialects.postgresql import Range
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import storage
from app.core.clock import company_zone
from app.seed_data.insert import insert

FILES = Path(__file__).parent / "files"
# Code, English, French, minutes.
TYPES = [
    ("consultation", "Construction consultation", "Consultation en construction", 60),
    ("site-visit", "Site visit", "Visite de chantier", 90),
    ("architecture", "Architecture consultation", "Consultation en architecture", 60),
    ("inspection", "Technical inspection", "Inspection technique", 90),
    ("maintenance", "Maintenance appointment", "Rendez-vous d’entretien", 60),
]
HOURS = [(time(9), time(12)), (time(13), time(17))]
# Month, day, reason. Only holidays with a fixed date: the others are added by the administrator.
HOLIDAYS = [
    (1, 1, "New Year's Day"),
    (6, 24, "Fête nationale du Québec"),
    (7, 1, "Canada Day"),
    (12, 25, "Christmas Day"),
]
UPDATES = [
    (-149, "The frame is up", "Walls, floors and roof timbers are in place. The roofers start next."),
    (-58, "Siding has started on the upper floor", "The ground floor is clad and its windows are in. The crew now works on the upper floor and moves up to the gables from there."),
    (-3, "Windows for the upper floors are late", "The supplier has not delivered the windows for the upper floor and the attic. Interior work continues on the ground floor, and we will confirm the effect on the schedule once we have a delivery date."),
]  # fmt: skip


class File(NamedTuple):
    file: str
    title: str
    category: str
    days: int
    mime: str = "image/webp"


DOCUMENTS = [
    File("progress-ground.webp", "Ground floor framed", "PHOTOGRAPH", -215),
    File("progress-inside.webp", "Inside the timber frame", "PHOTOGRAPH", -176),
    File("progress-frame.webp", "Frame complete", "PHOTOGRAPH", -149),
    File("progress-walls.webp", "Outside walls going up", "PHOTOGRAPH", -58),
    File("perspective-drawing.pdf", "Street view, sheet A-901", "DRAWING", -330, "application/pdf"),
    File("progress-report.pdf", "Progress report", "PROGRESS_REPORT", -3, "application/pdf"),
]


async def reference_data(db: AsyncSession, zone: ZoneInfo) -> None:
    for i, (code, en, fr, minutes) in enumerate(TYPES):
        await insert(db, "appointment_types", code=code, name_en=en, name_fr=fr, duration_minutes=minutes, position=i)
    for weekday in range(1, 6):
        for starts, ends in HOURS:
            await insert(db, "availability_rules", weekday=weekday, starts=starts, ends=ends)
    this_year = date.today().year
    for year in (this_year, this_year + 1):
        for month, day, reason in HOLIDAYS:
            closed = datetime(year, month, day, tzinfo=zone)
            await insert(db, "availability_exceptions", during=Range(closed, closed + timedelta(days=1)), reason=reason)


async def client_records(db: AsyncSession, zone: ZoneInfo) -> None:
    async def one(query: str, **values: Any) -> Any:
        return await db.scalar(text(query), values)

    who = "SELECT {} FROM users u JOIN {} p ON p.user_id = u.id WHERE u.email = :email"
    amira, client = [await one(who.format(c, "clients"), email="client@corbel.example") for c in ("u.id", "p.id")]
    claire, host = [await one(who.format(c, "employees"), email="manager@corbel.example") for c in ("u.id", "p.id")]
    project = await one("SELECT id FROM projects WHERE slug = 'hillcrest' AND client_id = :client", client=client)
    if not (client and host and project):
        return
    project_reference = await one("SELECT reference FROM projects WHERE id = :id", id=project)
    service = await one("SELECT id FROM services WHERE code = 'kitchens'")
    type_id = "SELECT id FROM appointment_types WHERE code = :code"
    sample = {"is_demonstration": True}

    def ago(days: int, hour: int = 14) -> datetime:
        return datetime.now(UTC).replace(hour=hour, minute=10) + timedelta(days=days)

    def working_day(days: int, hour: int) -> datetime:
        """The first weekday that is not a holiday, counting away from today."""
        day, step = date.today() + timedelta(days=days), 1 if days > 0 else -1
        while day.isoweekday() > 5 or (day.month, day.day) in {(m, d) for m, d, _ in HOLIDAYS}:
            day += timedelta(days=step)
        return datetime.combine(day, time(hour), zone)

    # A second request that waits for the client's answer.
    asked = await insert(
        db, "service_requests", client_id=client, service_id=service, contact_name="Amira Haddad",
        contact_email="client@corbel.example", contact_phone="+1 514-555-0177", construction_type="Bathroom",
        location="Laval, Quebec", description="Renovate the bathroom of my mother's bungalow and make the shower step-free.",
        status="INFO_REQUESTED", created_at=ago(-9), **sample,
    )  # fmt: skip
    asked_reference = await one("SELECT reference FROM service_requests WHERE id = :id", id=asked)
    question = "Could you send us a photo of the bathroom as it is today, and tell us how wide its door is?"
    for before, after, note, days in [
        (None, "NEW", None, -9), ("NEW", "UNDER_REVIEW", None, -7), ("UNDER_REVIEW", "INFO_REQUESTED", question, -2),
    ]:  # fmt: skip
        await insert(
            db, "request_status_history", request_id=asked, from_status=before, to_status=after,
            message_to_client=note, changed_by=claire if before else amira, created_at=ago(days),
        )  # fmt: skip

    for code, start, minutes, status, note in [
        ("site-visit", working_day(-40, 10), 90, "COMPLETED", None),
        ("site-visit", working_day(6, 10), 90, "CONFIRMED", "We would like to see the upper floor."),
        ("consultation", working_day(13, 14), 60, "PENDING", None),
    ]:
        await insert(
            db, "reservations", client_id=client, appointment_type_id=await one(type_id, code=code),
            host_employee_id=host, project_id=project, during=Range(start, start + timedelta(minutes=minutes)),
            location="Hillcrest House, Hudson" if code == "site-visit" else None, client_note=note, status=status, **sample,
        )  # fmt: skip

    remarks: list[str] = []
    for category, subject, body, steps, talk in [
        ("TECHNICAL_ISSUE", "Water on the stairs", "After the rain on Monday there was water on the upper landing.",
         [("NEW", -140), ("UNDER_REVIEW", -139), ("IN_PROGRESS", -138), ("RESOLVED", -134), ("CLOSED", -127)],
         [(claire, "The temporary cover over the stair had moved. It is fixed in place again and the landing is dry.", -134)]),
        ("PROJECT_PROBLEM", "Sawdust on the neighbours' windows", "Our neighbours tell us that sawdust settles on their windows when the siding is cut.",
         [("NEW", -12), ("UNDER_REVIEW", -11), ("IN_PROGRESS", -8)],
         [(claire, "Thank you for telling us. The siding is now cut inside the garage, and the street is swept every evening. We will check again at the end of next week.", -8)]),
    ]:  # fmt: skip
        remark = await insert(
            db, "complaints", client_id=client, project_id=project, category=category, subject=subject,
            description=body, status=steps[-1][0], created_at=ago(steps[0][1]), **sample,
        )  # fmt: skip
        before = None
        for status, days in steps:
            await insert(
                db, "complaint_status_history", complaint_id=remark, from_status=before, to_status=status,
                changed_by=claire if before else amira, created_at=ago(days),
            )  # fmt: skip
            before = status
        for author, words, days in talk:
            await insert(db, "messages", author_id=author, complaint_id=remark, body=words, created_at=ago(days, 16))
        remarks.append(await one("SELECT reference FROM complaints WHERE id = :id", id=remark))

    for author, words, days in [
        (amira, "Can our children see their rooms before the windows are in?", -5),
        (claire, "Yes, together with one of us. We have helmets for children on site. Please book a site visit and tell us how many of you will come.", -4),
    ]:  # fmt: skip
        await insert(db, "messages", author_id=author, project_id=project, body=words, created_at=ago(days, 15))
    for days, title, body in UPDATES:
        await insert(
            db, "project_updates", project_id=project, author_id=claire, title=title, body=body,
            released_to_client_at=ago(days), created_at=ago(days),
        )  # fmt: skip
    for f in DOCUMENTS:
        data = (FILES / f.file).read_bytes()
        key = f"seed/{f.file}"
        target = storage.path_of(key)
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(FILES / f.file, target)
        await insert(
            db, "documents", project_id=project, uploaded_by=claire, category=f.category, title=f.title,
            original_name=f.file, storage_key=key, mime_type=f.mime, size_bytes=len(data),
            sha256=hashlib.sha256(data).digest(), released_to_client_at=ago(f.days), created_at=ago(f.days),
        )  # fmt: skip

    for kind, entity, key_, params, days, read in [
        ("COMPLAINT_STATUS", "complaint", None, {"reference": remarks[1], "title": "Sawdust on the neighbours' windows", "status": "IN_PROGRESS"}, -8, True),
        ("MESSAGE", "project", project, {"reference": project_reference, "title": "Hillcrest House"}, -4, False),
        ("REQUEST_STATUS", "request", asked, {"reference": asked_reference, "title": "Laval, Quebec", "status": "INFO_REQUESTED"}, -2, False),
    ]:  # fmt: skip
        await insert(
            db, "notifications", user_id=amira, kind=kind, entity_type=entity, entity_id=key_, params=params,
            created_at=ago(days, 16), read_at=ago(days, 18) if read else None,
        )  # fmt: skip


async def fill_portal(db: AsyncSession) -> None:
    zone = await company_zone(db)
    await reference_data(db, zone)
    await client_records(db, zone)
