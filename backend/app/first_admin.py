"""Invites an administrator: python -m app.first_admin --name "Ada Roy" --email ada@site.ca

The command never sees a password. The person chooses it through the emailed link. Whoever can run commands on the
server may invite further administrators in the same way."""

import argparse
import asyncio
import sys

from pydantic import ValidationError
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.db import get_sessionmaker
from app.core.inputs import Email, Input, Language, Name
from app.modules.audit.service import record
from app.modules.users.models import Employee, Role, User
from app.worker.mailer import require_email
from app.worker.queue import enqueue
from app.worker.tasks import account_email


class Invitation(Input):
    full_name: Name
    email: Email
    language: Language = "en"


async def invite(db: AsyncSession, data: Invitation) -> tuple[bool, str]:
    """Whether it worked, and what to tell the person at the keyboard."""
    require_email()
    # Two of these commands at the same time take turns.
    await db.execute(select(func.pg_advisory_xact_lock(func.hashtext("administrators"))))
    user = await db.scalar(select(User).where(User.email == data.email))
    if user is None:
        role = (await db.scalars(select(Role.id).where(Role.code == "ADMIN"))).one()
        user = User(email=data.email, full_name=data.full_name, language=data.language, role_id=role)
        db.add(user)
        await db.flush()
        db.add(Employee(user_id=user.id, job_title="Administrator"))
        record(db, "account.invited", None, ("user", user.id), role="ADMIN")
    elif user.role.code != "ADMIN" or not user.is_active:
        return False, "An account with this address exists and cannot administer. Use another address."
    elif user.password_hash is not None:
        return False, "This administrator has a password already. A new one is chosen on the sign-in page."
    await enqueue(db, account_email, user_id=user.id, kind="INVITATION")
    await db.commit()
    return True, f"Invitation sent to {data.email}. The link in it opens the account."


async def main() -> int:
    about = argparse.ArgumentParser(prog="python -m app.first_admin", description=(__doc__ or "").partition(":")[0])
    about.add_argument("--name", required=True)
    about.add_argument("--email", required=True)
    about.add_argument("--language", default="en", choices=["en", "fr"])
    given = about.parse_args()
    try:
        data = Invitation(full_name=given.name, email=given.email, language=given.language)
    except ValidationError as e:
        print("Not accepted: " + "; ".join(f"{p['loc'][0]}: {p['msg']}" for p in e.errors()))
        return 1
    async with get_sessionmaker()() as db:
        done, words = await invite(db, data)
    print(words)
    return 0 if done else 1


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
