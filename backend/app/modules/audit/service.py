from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.audit.models import ActivityLog


def record(
    db: AsyncSession,
    action: str,
    user_id: int | None,
    entity: tuple[str, int] | None = None,
    ip: str | None = None,
    **changes: Any,
) -> None:
    """Add to the activity log, in the same transaction as the change itself. Never pass passwords or tokens."""
    kind, key = entity or (None, None)
    db.add(ActivityLog(action=action, user_id=user_id, entity_type=kind, entity_id=key, ip=ip, changes=changes))
