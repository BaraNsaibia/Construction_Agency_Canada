from datetime import timedelta

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.rate_limit import limit
from app.modules.audit.service import record
from app.modules.notifications.service import administrators, notify
from app.modules.public.models import ContactSubmission
from app.modules.public.schemas import ContactInput


async def contact(db: AsyncSession, data: ContactInput, ip: str) -> None:
    await limit("visitor-form-ip", ip, 10, timedelta(hours=1))
    await limit("visitor-form", data.email, 5, timedelta(days=1))
    row = ContactSubmission(**data.model_dump())
    db.add(row)
    await db.flush()
    record(db, "contact.created", None, ("contact", row.id), ip)
    await notify(db, await administrators(db), "NEW_CONTACT", "contact", row.id, name=data.name)
    await db.commit()
