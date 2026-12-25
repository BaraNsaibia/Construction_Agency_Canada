"""Who is making this request, and which roles may continue."""

from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Annotated, Literal

from fastapi import Depends, Request
from sqlalchemy import select, update

from app.core.config import get_settings
from app.core.db import Db
from app.core.errors import AppError
from app.core.security import hash_token
from app.modules.auth.models import UserSession
from app.modules.users.models import Client, Employee, Role, User

RoleCode = Literal["ADMIN", "PROJECT_MANAGER", "EMPLOYEE", "CLIENT"]
STAFF: tuple[RoleCode, ...] = ("ADMIN", "PROJECT_MANAGER", "EMPLOYEE")


@dataclass(frozen=True)
class SessionLength:
    total: timedelta
    idle: timedelta


# Staff see many clients' records, so their sessions are shorter.
CLIENT_SESSION = SessionLength(total=timedelta(days=30), idle=timedelta(days=7))
STAFF_SESSION = SessionLength(total=timedelta(days=7), idle=timedelta(hours=12))


def session_length(role: str) -> SessionLength:
    return CLIENT_SESSION if role == "CLIENT" else STAFF_SESSION


@dataclass(frozen=True)
class Actor:
    user_id: int
    session_id: int
    role: RoleCode
    client_id: int | None
    employee_id: int | None


async def current_actor(request: Request, db: Db) -> Actor:
    refused = AppError(401, "NOT_SIGNED_IN", "Please sign in to continue.")
    token = request.cookies.get(get_settings().cookie_name)
    if not token:
        raise refused
    now = datetime.now(UTC)
    row = (
        await db.execute(
            select(UserSession.id, UserSession.last_seen_at, User.id, Role.code, Client.id, Employee.id)
            .join(User, User.id == UserSession.user_id)
            .join(Role, Role.id == User.role_id)
            .outerjoin(Client, Client.user_id == User.id)
            .outerjoin(Employee, Employee.user_id == User.id)
            .where(UserSession.token_hash == hash_token(token), UserSession.expires_at > now, User.is_active)
        )
    ).one_or_none()
    if row is None:
        raise refused
    session_id, seen, user_id, role, client_id, employee_id = row
    if seen < now - session_length(role).idle:
        raise refused
    if seen < now - timedelta(minutes=5):
        await db.execute(update(UserSession).where(UserSession.id == session_id).values(last_seen_at=now))
        await db.commit()
    return Actor(user_id, session_id, role, client_id, employee_id)


SignedIn = Annotated[Actor, Depends(current_actor)]


def require(*roles: RoleCode) -> Callable[[Actor], Awaitable[Actor]]:
    async def check(actor: SignedIn) -> Actor:
        if actor.role not in roles:
            raise AppError(403, "NOT_ALLOWED", "Your account does not have access to this.")
        return actor

    return check


AdminOnly = Annotated[Actor, Depends(require("ADMIN"))]
ManagersOnly = Annotated[Actor, Depends(require("ADMIN", "PROJECT_MANAGER"))]
StaffOnly = Annotated[Actor, Depends(require(*STAFF))]
ClientOnly = Annotated[Actor, Depends(require("CLIENT"))]
