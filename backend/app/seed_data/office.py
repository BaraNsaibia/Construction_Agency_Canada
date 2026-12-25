"""What the team's screens show: a price list, costs, a quotation and the projects on the website. Every row is a sample."""

from datetime import UTC, date, datetime, time, timedelta
from typing import Any, NamedTuple

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.seed_data.insert import insert

SOURCE = "Invented figure for the demonstration. Not a supplier's price."
# Code, name, category, unit, price.
PRICES = [
    ("CONCRETE-30", "Concrete, 30 MPa, placed", "MATERIAL", "m³", 305),
    ("REBAR", "Reinforcing steel, cut and bent", "MATERIAL", "t", 2450),
    ("TIMBER-FRAME", "Timber frame wall with insulation", "MATERIAL", "m²", 265),
    ("SIDING-WOOD", "Painted wood siding on battens", "MATERIAL", "m²", 168),
    ("BRICK-WALL", "Brick wall with cavity and insulation", "MATERIAL", "m²", 385),
    ("ROOF-METAL", "Standing seam metal roof with insulation", "MATERIAL", "m²", 290),
    ("WINDOW-TRIPLE", "Triple-glazed window, wood and aluminium", "MATERIAL", "m²", 940),
    ("DOOR-ENTRANCE", "Insulated entrance door, solid oak", "MATERIAL", "piece", 5400),
    ("CARPENTER", "Carpenter", "LABOUR", "hour", 92),
    ("MASON", "Mason", "LABOUR", "hour", 96),
    ("SITE-MANAGER", "Site supervision", "LABOUR", "hour", 118),
    ("CRANE", "Mobile crane with operator", "EQUIPMENT", "day", 2650),
    ("SCAFFOLD", "Scaffolding, per wall area and month", "EQUIPMENT", "m²", 14),
    ("DEMOLITION", "Selective demolition and disposal", "SUBCONTRACT", "m³", 175),
    ("ELECTRICAL", "Electrical installation", "SUBCONTRACT", "m²", 165),
]
# Days from today, category, description, amount.
COSTS = [
    (-285, "SUBCONTRACT", "Excavation and drainage", 48_500),
    (-262, "MATERIAL", "Concrete and reinforcement, footings and slab", 61_200),
    (-235, "MATERIAL", "Timber and beams, ground and upper floor", 74_800),
    (-205, "LABOUR", "Framing crew", 96_400),
    (-176, "MATERIAL", "Timber, attic and roof", 58_300),
    (-160, "EQUIPMENT", "Mobile crane for the roof timbers", 10_600),
    (-135, "MATERIAL", "Metal roof and insulation", 82_700),
    (-120, "LABOUR", "Roofers", 38_900),
    (-88, "MATERIAL", "Siding, stone and insulation, ground floor", 64_500),
    (-60, "MATERIAL", "Windows, ground floor and garage", 57_200),
    (-25, "SUBCONTRACT", "Water and drainage, first instalment", 41_800),
    (-12, "SUBCONTRACT", "Electrical wiring, first instalment", 36_500),
]
QUOTED = [
    ("Foundations and timber frame", 412_000), ("Roof, outside walls and windows", 356_000), ("Heating, ventilation, water and electricity", 198_000),
    ("Interior work", 246_000), ("Terrace, garden and driveway", 72_000),
]  # fmt: skip


class SampleRating(NamedTuple):
    client: str
    email: str
    shown: str
    stars: int
    language: str
    comment: str


# Invented clients of the finished houses. The website marks what they say as samples.
RATINGS = {
    "lakeside": SampleRating("Julien Caron", "julien@corbel.example", "Julien C.", 5, "fr", "Le chantier est resté propre et nous savions chaque semaine où en étaient les travaux. Le salon ouvert sur le lac est encore plus beau que sur les plans."),
    "fieldstone": SampleRating("Marc-André Gagnon", "marc-andre@corbel.example", "Marc-André G.", 5, "fr", "Ils ont réparé les murs de pierre sans rien leur enlever de leur caractère. L’agrandissement est lumineux, et la maison est enfin chaude en hiver."),
    "maple-row": SampleRating("Priya Nair", "priya@corbel.example", "Priya N.", 4, "en", "The houses were ready a month later than planned, but we were told early and we knew why. The work itself is excellent."),
    "orchard": SampleRating("Helen Whitmore", "helen@corbel.example", "Helen W.", 5, "en", "We wanted everything on one floor for later in life. They listened, and the kitchen looks straight out at the apple trees."),
}  # fmt: skip


async def rated_by_client(db: AsyncSession, project: int, sample: SampleRating, day: date, publisher: int) -> None:
    role = await db.scalar(text("SELECT id FROM roles WHERE code = 'CLIENT'"))
    # Without a password nobody can sign in to this account.
    user = await insert(
        db, "users", role_id=role, email=sample.email, full_name=sample.client, language=sample.language,
        is_demonstration=True,
    )  # fmt: skip
    client = await insert(db, "clients", user_id=user)
    await db.execute(text("UPDATE projects SET client_id = :client WHERE id = :id"), {"client": client, "id": project})
    given = datetime.combine(day + timedelta(days=24), time(15), UTC)
    await insert(
        db, "project_ratings", project_id=project, client_id=client, stars=sample.stars, comment=sample.comment,
        language=sample.language, may_publish=True, public_name=sample.shown, rated_at=given, created_at=given,
        published_at=given + timedelta(days=2), published_by=publisher, is_demonstration=True,
    )  # fmt: skip


async def website_project(db: AsyncSession, p: dict[str, Any], actor: int) -> None:
    """Publishes a sample house. One that already has its texts is left as the administrator made it."""
    known = await db.scalar(
        text("""
            UPDATE projects SET summary_en = :en, summary_fr = :fr, is_public = true,
              status = CASE status WHEN 'PLANNING' THEN :status ELSE status END,
              start_date = coalesce(start_date, :start), deadline = coalesce(deadline, :end)
            WHERE slug = :slug AND is_demonstration AND summary_en = '' AND NOT is_public RETURNING id
        """),
        {
            "en": p["summary_en"], "fr": p["summary_fr"], "slug": p["slug"], "status": p["status"],
            "start": date.fromisoformat(p["start"]), "end": date.fromisoformat(p["end"]),
        },
    )  # fmt: skip
    if known or await db.scalar(text("SELECT id FROM projects WHERE slug = :slug"), {"slug": p["slug"]}):
        return
    done = p["status"] == "COMPLETED"
    project = await insert(
        db, "projects", slug=p["slug"], title=p["title"], category=p["category"], location=p["location"],
        description=p["summary_en"], summary_en=p["summary_en"], summary_fr=p["summary_fr"], status=p["status"],
        start_date=date.fromisoformat(p["start"]), deadline=date.fromisoformat(p["end"]),
        completed_on=date.fromisoformat(p["end"]) if done else None,
        progress_override_pct=100 if done else p["progress"], progress_override_reason="Entered with the sample records.",
        is_public=True, is_demonstration=True,
    )  # fmt: skip
    await db.execute(text("SELECT recalculate_progress(:project, :actor)"), {"project": project, "actor": actor})
    if done and p["slug"] in RATINGS:
        await rated_by_client(db, project, RATINGS[p["slug"]], date.fromisoformat(p["end"]), actor)


async def fill_office(db: AsyncSession, website: dict[str, Any]) -> None:
    today = date.today()
    manager = await db.scalar(text("SELECT id FROM users WHERE email = 'manager@corbel.example'"))
    if manager is None:
        return
    for code, name, category, unit, price in PRICES:
        await insert(
            db, "cost_items", code=code, name=name, category=category, unit=unit, unit_price=price, source=SOURCE,
            priced_on=today, is_demonstration=True,
        )  # fmt: skip
    for p in website["projects"]:
        await website_project(db, p, manager)
    row = (
        await db.execute(
            text(
                "SELECT id, source_request_id FROM projects WHERE slug = 'hillcrest' AND is_demonstration AND source_request_id IS NOT NULL"
            )
        )
    ).one_or_none()
    if row is None:
        return
    for days, category, description, amount in COSTS:
        await insert(
            db, "cost_entries", project_id=row.id, category=category, description=description, amount=amount,
            incurred_on=today + timedelta(days=days), recorded_by=manager,
        )  # fmt: skip
    sent = datetime.now(UTC) - timedelta(days=395)
    quotation = await insert(
        db, "quotations", request_id=row.source_request_id, status="ACCEPTED", is_preliminary=False, tax_rate=0.14975,
        valid_until=sent.date() + timedelta(days=30), created_by=manager, issued_by=manager, issued_at=sent,
        answered_at=sent + timedelta(days=8), created_at=sent,
    )  # fmt: skip
    for position, (description, price) in enumerate(QUOTED):
        await insert(
            db, "quotation_lines", quotation_id=quotation, position=position, description=description, quantity=1,
            unit="lot", unit_price=price,
        )  # fmt: skip
