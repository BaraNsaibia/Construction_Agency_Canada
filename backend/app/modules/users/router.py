from typing import Annotated

from fastapi import APIRouter, Depends

from app.core.db import Db
from app.core.paging import Page, Paging
from app.modules.auth.actor import AdminOnly
from app.modules.users import service
from app.modules.users.schemas import RoleInput, StaffInput, UserFilter, UserOut

router = APIRouter(prefix="/users", tags=["Accounts, administrators only"])


@router.get("")
async def list_users(db: Db, _: AdminOnly, where: Annotated[UserFilter, Depends()], paging: Paging) -> Page[UserOut]:
    """Every account."""
    return await service.list_users(db, where, paging)


@router.post("", status_code=201)
async def invite(data: StaffInput, db: Db, actor: AdminOnly) -> UserOut:
    """Invites a member of staff by email. They choose their own password."""
    return await service.invite(db, actor, data)


@router.post("/{user_id}/activate")
async def activate(user_id: int, db: Db, actor: AdminOnly) -> UserOut:
    """Lets a person sign in again."""
    return await service.set_active(db, actor, user_id, True)


@router.post("/{user_id}/deactivate")
async def deactivate(user_id: int, db: Db, actor: AdminOnly) -> UserOut:
    """Stops a person from signing in and ends their sessions at once."""
    return await service.set_active(db, actor, user_id, False)


@router.post("/{user_id}/role")
async def change_role(user_id: int, data: RoleInput, db: Db, actor: AdminOnly) -> UserOut:
    """Changes the role of a member of staff."""
    return await service.set_role(db, actor, user_id, data.role)
