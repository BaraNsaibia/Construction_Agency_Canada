"""Fills an empty local database with labelled demonstration records: python -m app.seed

Creates the local administrator. Refuses to run in production. A database that already has records only receives
the parts of the demonstration that are missing from it.
"""

import asyncio
import json
import os
import sys
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from typing import Any

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.db import get_sessionmaker
from app.core.security import MIN_PASSWORD, hash_password
from app.modules.audit.service import record
from app.seed_data.hillcrest import MILESTONES, TASKS
from app.seed_data.insert import insert
from app.seed_data.model import fill_model, is_complete
from app.seed_data.office import fill_office
from app.seed_data.portal import fill_portal

WEBSITE = Path(__file__).parent / "seed_data" / "website.json"


async def account(db: AsyncSession, role: str, email: str, name: str, password: str, **profile: Any) -> tuple[int, int]:
    """Returns the account and its client or employee record."""
    role_id = await db.scalar(text("SELECT id FROM roles WHERE code = :code"), {"code": role})
    user = await insert(
        db,
        "users",
        role_id=role_id,
        email=email,
        full_name=name,
        password_hash=await hash_password(password),
        email_verified_at=datetime.now(UTC),
        is_demonstration=True,
    )
    return user, await insert(db, "clients" if role == "CLIENT" else "employees", user_id=user, **profile)


async def hillcrest(
    db: AsyncSession,
    parts: list[dict[str, Any]],
    client: int,
    manager: tuple[int, int],
    supervisor: tuple[int, int],
    service: int,
) -> None:
    today = date.today()

    def day(offset: int) -> date:
        return today + timedelta(days=offset)

    request = await insert(
        db,
        "service_requests",
        reference=f"REQ-{day(-420).year}-0001",
        client_id=client,
        service_id=service,
        contact_name="Amira Haddad",
        contact_email="client@corbel.example",
        location="Hudson, Quebec",
        description="A house for a family of five on a sloping lot, with a garage and a room to work above it.",
        status="CONVERTED",
        is_demonstration=True,
        created_at=datetime.now(UTC) - timedelta(days=420),
    )
    for before, after, note, age in [
        (None, "NEW", None, 420),
        ("NEW", "UNDER_REVIEW", None, 417),
        ("UNDER_REVIEW", "APPROVED", "We visited the lot and can start the design.", 405),
        ("APPROVED", "CONVERTED", None, 360),
    ]:
        await insert(
            db,
            "request_status_history",
            request_id=request,
            from_status=before,
            to_status=after,
            message_to_client=note,
            changed_by=manager[0] if before else None,
            created_at=datetime.now(UTC) - timedelta(days=age),
        )
    project = await insert(
        db,
        "projects",
        slug="hillcrest",
        client_id=client,
        source_request_id=request,
        title="Hillcrest House",
        category="house",
        location="Hudson, Quebec",
        description="A white family house with a wooden garage and a studio above it.",
        status="IN_PROGRESS",
        budget=1_480_000,
        start_date=day(TASKS[0].start),
        deadline=day(max(t.end for t in TASKS)),
        is_demonstration=True,
    )
    for (_, employee), role in ((manager, "MANAGER"), (supervisor, "MEMBER")):
        await db.execute(
            text("INSERT INTO project_members (project_id, employee_id, role) VALUES (:project, :employee, :role)"),
            {"project": project, "employee": employee, "role": role},
        )
    for title, due, reached in MILESTONES:
        await insert(
            db,
            "project_milestones",
            project_id=project,
            title=title,
            due_on=day(due),
            reached_on=None if reached is None else day(reached),
            client_visible=True,
        )

    await fill_model(db, parts)
    await db.execute(text("SELECT recalculate_progress(:project, :actor)"), {"project": project, "actor": manager[0]})


async def fill(admin_email: str, admin_password: str, demo_password: str) -> bool:
    website = json.loads(WEBSITE.read_text(encoding="utf-8"))
    async with get_sessionmaker().begin() as db:
        if await db.scalar(text("SELECT count(*) FROM company_settings")):
            return await add_missing(db, website)
        await db.execute(
            text("INSERT INTO company_settings (name, email, phone, address, latitude, longitude, currency, time_zone, figures, is_demonstration) VALUES (:name, :email, :phone, :address, :latitude, :longitude, :currency, :time_zone, CAST(:figures AS jsonb), true)"),
            website["company"] | {"figures": json.dumps(website["company"]["figures"])},
        )  # fmt: skip
        services = {s["code"]: await insert(db, "services", position=i, **s) for i, s in enumerate(website["services"])}
        admin, _ = await account(
            db, "ADMIN", admin_email, "Local Administrator", admin_password, job_title="Administrator"
        )
        manager = await account(
            db,
            "PROJECT_MANAGER",
            "manager@corbel.example",
            "Claire Tremblay",
            demo_password,
            job_title="Project manager",
            takes_appointments=True,
        )
        supervisor = await account(
            db,
            "EMPLOYEE",
            "site@corbel.example",
            "Daniel Roy",
            demo_password,
            job_title="Site supervisor",
            skills=["Timber framing", "Wood siding"],
        )
        _, client = await account(
            db,
            "CLIENT",
            "client@corbel.example",
            "Amira Haddad",
            demo_password,
            phone="+1 514-555-0177",
        )
        await hillcrest(db, website["hillcrest"], client, manager, supervisor, services["houses"])
        await fill_portal(db)
        # The other houses of the website have no team: only an administrator sees them inside.
        await fill_office(db, website)
        record(db, "database.seeded", admin)
    return True


async def add_missing(db: AsyncSession, website: dict[str, Any]) -> bool:
    """Brings a demonstration database made in an earlier phase up to date. Only sample projects are changed."""
    sample = await db.scalar(text("SELECT is_demonstration FROM company_settings"))
    if not sample:
        return False
    parts = []
    if not await db.scalar(text("SELECT count(*) FROM appointment_types")):
        await fill_portal(db)
        parts.append("portal")
    if not await db.scalar(text("SELECT count(*) FROM cost_items")):
        await fill_office(db, website)
        parts.append("office")
    if not await is_complete(db):
        await fill_model(db, website["hillcrest"])
        parts.append("model")
    for part in parts:
        record(db, "database.seeded", None, part=part)
    return bool(parts)


async def main() -> int:
    if get_settings().app_env == "production":
        print("Refused: demonstration records do not belong in production.")
        return 1
    names = ("SEED_ADMIN_EMAIL", "SEED_ADMIN_PASSWORD", "SEED_CLIENT_PASSWORD")
    email, admin_password, demo_password = (os.environ.get(name, "") for name in names)
    if "@" not in email or min(len(admin_password), len(demo_password)) < MIN_PASSWORD:
        print(f"Set {', '.join(names)}. Passwords need at least {MIN_PASSWORD} characters.")
        return 1
    if await fill(email, admin_password, demo_password):
        print(
            f"Done. Administrator: {email}. Others: manager@, site@ and client@corbel.example. Passwords are in your .env file."
        )
    else:
        print("This database already has records. Nothing was changed.")
    return 0


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
