from datetime import date
from typing import Annotated

from fastapi import APIRouter, Query, Request
from pydantic import BaseModel

from app.core.db import Db
from app.core.inputs import Reference
from app.core.paging import Page, Paging, Search, Sort
from app.modules.auth.actor import ManagersOnly, StaffOnly
from app.modules.documents.router import RAW_BODY, FileName
from app.modules.documents.service import attach
from app.modules.projects.schemas import TaskStatus
from app.modules.tasks import reading, service
from app.modules.tasks.schemas import NewTask, Priority, Schedule, TaskDetail, TaskEdit, TaskMove, TaskRow

router = APIRouter(tags=["Tasks, staff"])


class Created(BaseModel):
    id: int


@router.get("/tasks")
async def tasks(
    db: Db, actor: StaffOnly, paging: Paging, q: Search = "", project: Reference | None = None,
    assignee: int | None = None, mine: bool = False, unassigned: bool = False,
    status: Annotated[list[TaskStatus] | None, Query()] = None, priority: Priority | None = None, late: bool = False,
    first: Annotated[date | None, Query(alias="from")] = None, last: Annotated[date | None, Query(alias="to")] = None,
    sort: Sort = "deadline",
) -> Page[TaskRow]:  # fmt: skip
    """Tasks of the projects this person may see, with filters for board, table and calendar."""
    return await reading.list_all(
        db, actor, paging, q, project, assignee, mine, unassigned, list(status or []), priority, late, first, last, sort
    )


@router.post("/tasks", status_code=201)
async def create(data: NewTask, db: Db, actor: ManagersOnly) -> Created:
    """Adds a task to a project."""
    return Created(id=await service.create(db, actor, data))


@router.get("/tasks/{task_id}")
async def task(task_id: int, db: Db, actor: StaffOnly) -> TaskDetail:
    """One task with what it waits for, what waits for it, its files and its building parts."""
    return await reading.get(db, actor, task_id)


@router.patch("/tasks/{task_id}", status_code=204)
async def edit(task_id: int, data: TaskEdit, db: Db, actor: ManagersOnly) -> None:
    """Changes a task. Refused if someone else changed it first."""
    await service.edit(db, actor, task_id, data)


@router.post("/tasks/{task_id}/status", status_code=204)
async def move(task_id: int, data: TaskMove, db: Db, actor: StaffOnly) -> None:
    """Moves a task and sets its completion. Progress and building model follow at once."""
    await service.move(db, actor, task_id, data)


@router.delete("/tasks/{task_id}", status_code=204)
async def remove(task_id: int, version: Annotated[int, Query(ge=1)], db: Db, actor: ManagersOnly) -> None:
    """Deletes a task. Refused once costs are recorded on it."""
    await service.remove(db, actor, task_id, version)


@router.post("/tasks/{task_id}/files", status_code=204, openapi_extra=RAW_BODY)
async def add_file(task_id: int, name: FileName, request: Request, db: Db, actor: StaffOnly) -> None:
    """Adds a file or photo to a task."""
    await service.accepts_files(db, actor, task_id)
    await attach(db, actor, "task", task_id, name, request.stream(), "ATTACHMENT", released=False)


@router.get("/projects/{reference}/schedule")
async def schedule(reference: Reference, db: Db, actor: StaffOnly) -> Schedule:
    """Tasks, stages and links of a project for the timeline."""
    return await reading.schedule(db, actor, reference)
