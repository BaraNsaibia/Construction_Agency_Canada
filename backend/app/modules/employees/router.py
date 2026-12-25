from typing import Annotated

from fastapi import APIRouter, Query

from app.core.db import Db
from app.core.paging import Page, Paging, Search, Sort
from app.modules.auth.actor import AdminOnly, ManagersOnly
from app.modules.employees import service
from app.modules.employees.schemas import EmployeeDetail, EmployeeEdit, EmployeeRow
from app.modules.users.schemas import StaffRole

router = APIRouter(prefix="/employees", tags=["Employees, staff"])


@router.get("")
async def employees(
    db: Db, _: ManagersOnly, paging: Paging, q: Search = "", role: Annotated[list[StaffRole] | None, Query()] = None,
    is_active: bool | None = None, skill: Annotated[str, Query(max_length=60)] = "", sort: Sort = "name",
) -> Page[EmployeeRow]:  # fmt: skip
    """The team, with hours planned against capacity."""
    return await service.list_all(db, paging, q, role or [], is_active, skill, sort)


@router.get("/{employee_id}")
async def employee(employee_id: int, db: Db, actor: ManagersOnly) -> EmployeeDetail:
    """One employee with their tasks, projects and appointments."""
    return await service.get(db, actor, employee_id)


@router.patch("/{employee_id}", status_code=204)
async def edit(employee_id: int, data: EmployeeEdit, db: Db, actor: AdminOnly) -> None:
    """Changes job, skills, capacity and whether they take appointments."""
    await service.edit(db, actor, employee_id, data)
