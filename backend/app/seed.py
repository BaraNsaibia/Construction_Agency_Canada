"""Fills an empty database with labelled demonstration records and an administrator: python -m app.seed

Refuses to run in production. A database that already has records is left as it is.
"""

import asyncio
import json
import os
import sys
from datetime import UTC, date, datetime, time, timedelta
from pathlib import Path
from typing import Any

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.db import get_sessionmaker
from app.core.security import MIN_PASSWORD, hash_password
from app.modules.audit.service import record
from app.seed_data.insert import insert

WEBSITE = Path(__file__).parent / "seed_data" / "website.json"
HOURS = [(time(9), time(12)), (time(13), time(17))]


async def account(db: AsyncSession, role: str, email: str, name: str, **columns: Any) -> int:
    role_id = await db.scalar(text("SELECT id FROM roles WHERE code = :code"), {"code": role})
    return await insert(db, "users", role_id=role_id, email=email, full_name=name, is_demonstration=True, **columns)


async def rating(db: AsyncSession, project: int, given: dict[str, Any], finished: date, publisher: int) -> None:
    """The client is invented. Without a password nobody can sign in to this account."""
    client = await insert(
        db, "clients", user_id=await account(db, "CLIENT", given["email"], given["client"], language=given["language"])
    )
    await db.execute(text("UPDATE projects SET client_id = :client WHERE id = :id"), {"client": client, "id": project})
    at = datetime.combine(finished + timedelta(days=24), time(15), UTC)
    await insert(
        db, "project_ratings", project_id=project, client_id=client, stars=given["stars"], comment=given["comment"],
        language=given["language"], may_publish=True, public_name=given["shown"], rated_at=at, created_at=at,
        published_at=at + timedelta(days=2), published_by=publisher, is_demonstration=True,
    )  # fmt: skip


async def project(db: AsyncSession, p: dict[str, Any], admin: int) -> None:
    done, start, end = p["status"] == "COMPLETED", date.fromisoformat(p["start"]), date.fromisoformat(p["end"])
    key = await insert(
        db, "projects", slug=p["slug"], title=p["title"], category=p["category"], location=p["location"],
        description=p["summary_en"], summary_en=p["summary_en"], summary_fr=p["summary_fr"], status=p["status"],
        start_date=start, deadline=end, completed_on=end if done else None, is_public=True, is_demonstration=True,
    )  # fmt: skip
    if "rating" in p:
        await rating(db, key, p["rating"], end, admin)


async def fill(admin_email: str, admin_password: str) -> bool:
    website = json.loads(WEBSITE.read_text(encoding="utf-8"))
    async with get_sessionmaker().begin() as db:
        if await db.scalar(text("SELECT count(*) FROM company_settings")):
            return False
        await db.execute(
            text("INSERT INTO company_settings (name, email, phone, address, latitude, longitude, currency, time_zone, figures, is_demonstration) VALUES (:name, :email, :phone, :address, :latitude, :longitude, :currency, :time_zone, CAST(:figures AS jsonb), true)"),
            website["company"] | {"figures": json.dumps(website["company"]["figures"])},
        )  # fmt: skip
        for weekday in range(1, 6):
            for starts, ends in HOURS:
                await insert(db, "availability_rules", weekday=weekday, starts=starts, ends=ends)
        for position, service in enumerate(website["services"]):
            await insert(db, "services", position=position, **service)
        admin = await account(
            db, "ADMIN", admin_email, "Local Administrator", password_hash=await hash_password(admin_password),
            email_verified_at=datetime.now(UTC),
        )  # fmt: skip
        await insert(db, "employees", user_id=admin, job_title="Administrator")
        for house in website["projects"]:
            await project(db, house, admin)
        record(db, "database.seeded", admin)
    return True


async def main() -> int:
    if get_settings().app_env == "production":
        print("Refused: demonstration records do not belong in production.")
        return 1
    email, password = os.environ.get("SEED_ADMIN_EMAIL", ""), os.environ.get("SEED_ADMIN_PASSWORD", "")
    if "@" not in email or len(password) < MIN_PASSWORD:
        print(f"Set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD. The password needs at least {MIN_PASSWORD} characters.")
        return 1
    if await fill(email, password):
        print(f"Done. Administrator: {email}. Password: SEED_ADMIN_PASSWORD.")
    else:
        print("This database already has records. Nothing was changed.")
    return 0


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
