"""Invites the first administrator of a new installation: python -m app.first_admin --name "Ada Roy" --email ada@site.ca

The command never sees a password. The person chooses it through the emailed link. Once somebody can administer, further
accounts are made on the Accounts page, so this refuses."""

import argparse
import asyncio
import sys

from pydantic import ValidationError
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.db import get_sessionmaker
from app.modules.users.models import Role, User
from app.modules.users.schemas import StaffInput
from app.modules.users.service import invite
from app.worker.queue import enqueue
from app.worker.tasks import account_email


async def first_admin(db: AsyncSession, data: StaffInput) -> tuple[bool, str]:
    """Whether it worked, and what to tell the person at the keyboard."""
    # Two of these commands at the same time take turns.
    await db.execute(select(func.pg_advisory_xact_lock(func.hashtext("administrators"))))
    administrators = select(User).join(Role, Role.id == User.role_id).where(Role.code == "ADMIN", User.is_active)
    if await db.scalar(administrators.where(User.password_hash.is_not(None)).limit(1)):
        return False, "There is an administrator already. Invite others on the Accounts page."
    known = await db.scalar(select(User).where(func.lower(User.email) == data.email.lower()))
    if known is None:
        await invite(db, None, data)
        return True, f"Invitation sent to {data.email}. The link in it opens the account."
    if await db.scalar(administrators.where(User.id == known.id)):
        await enqueue(db, account_email, user_id=known.id, kind="INVITATION")
        await db.commit()
        return (
            True,
            f"{data.email} was invited before and has not opened the account yet. The invitation was sent again.",
        )
    return False, "An account with this address exists and is not an administrator. Use another address."


async def main() -> int:
    about = argparse.ArgumentParser(prog="python -m app.first_admin", description=(__doc__ or "").partition(":")[0])
    about.add_argument("--name", required=True)
    about.add_argument("--email", required=True)
    about.add_argument("--title", default="Administrator", help="job title")
    about.add_argument("--language", default="en", choices=["en", "fr"])
    given = about.parse_args()
    try:
        data = StaffInput(
            full_name=given.name, email=given.email, role="ADMIN", job_title=given.title, language=given.language
        )
    except ValidationError as e:
        print("Not accepted: " + "; ".join(f"{p['loc'][0]}: {p['msg']}" for p in e.errors()))
        return 1
    async with get_sessionmaker()() as db:
        done, words = await first_admin(db, data)
    print(words)
    return 0 if done else 1


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
