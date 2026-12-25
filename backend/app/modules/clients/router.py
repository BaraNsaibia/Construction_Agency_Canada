from typing import Literal

from fastapi import APIRouter

from app.core.db import Db
from app.core.paging import Page, Paging, Search, Sort
from app.modules.auth.actor import AdminOnly, ManagersOnly
from app.modules.clients import service
from app.modules.clients.schemas import ClientDetail, ClientEdit, ClientRow

router = APIRouter(prefix="/clients", tags=["Clients, staff"])


@router.get("")
async def clients(
    db: Db, actor: ManagersOnly, paging: Paging, q: Search = "", is_active: bool | None = None,
    work: Literal["projects", "requests"] | None = None, sort: Sort = "name",
) -> Page[ClientRow]:  # fmt: skip
    """Clients. A project manager sees the ones of their projects and requests."""
    return await service.list_all(db, actor, paging, q, is_active, work, sort)


@router.get("/{client_id}")
async def client(client_id: int, db: Db, actor: ManagersOnly) -> ClientDetail:
    """One client with their projects, requests, appointments and remarks."""
    return await service.get(db, actor, client_id)


@router.patch("/{client_id}", status_code=204)
async def edit(client_id: int, data: ClientEdit, db: Db, actor: AdminOnly) -> None:
    """Changes the contact details of a client."""
    await service.edit(db, actor, client_id, data)
