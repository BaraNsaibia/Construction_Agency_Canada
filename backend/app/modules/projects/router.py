from typing import Annotated

from fastapi import APIRouter, Query, Request

from app.core.db import Db
from app.core.inputs import Reference
from app.core.paging import Page, Paging, Search, Sort
from app.modules.auth.actor import AdminOnly, ClientOnly, ManagersOnly, StaffOnly
from app.modules.documents import staff as documents
from app.modules.documents.router import RAW_BODY, FileName
from app.modules.documents.schemas import Category, StaffDocument
from app.modules.documents.service import attach
from app.modules.projects import files, manage, parts, service
from app.modules.projects import staff as reading
from app.modules.projects.schemas import ClientProjectDetail, ClientProjectRow, ProjectStatus
from app.modules.projects.staff_schemas import (
    CostInput,
    DeleteInput,
    MemberInput,
    MilestoneInput,
    NewProject,
    ProgressInput,
    ProjectCategory,
    ProjectCosts,
    ProjectDetail,
    ProjectEdit,
    ProjectRow,
    StatusInput,
    UpdateInput,
)
from app.modules.requests.schemas import Receipt

portal = APIRouter(prefix="/portal/projects", tags=["Client portal"])
staff = APIRouter(prefix="/projects", tags=["Projects, staff"])
Version = Annotated[int, Query(ge=1, description="The version you are looking at")]


@portal.get("")
async def my_projects(db: Db, actor: ClientOnly) -> list[ClientProjectRow]:
    """One's own projects."""
    return await service.list_for_client(db, actor)


@portal.get("/{reference}")
async def my_project(reference: str, db: Db, actor: ClientOnly) -> ClientProjectDetail:
    """One project with what has been released to the client: progress, stages, news and visible tasks."""
    return await service.get_for_client(db, actor, reference)


@staff.get("")
async def projects(
    db: Db, actor: StaffOnly, paging: Paging, q: Search = "",
    status: Annotated[list[ProjectStatus] | None, Query()] = None,
    category: ProjectCategory | None = None, archived: bool = False, late: bool = False, sort: Sort = "-created_at",
) -> Page[ProjectRow]:  # fmt: skip
    """Projects this person may see. Administrators see all, others the ones they work on."""
    return await reading.list_all(db, actor, paging, q, list(status or []), category, archived, late, sort)


@staff.post("", status_code=201)
async def create(data: NewProject, db: Db, actor: AdminOnly) -> Receipt:
    """Opens a project."""
    return Receipt(reference=await manage.create(db, actor, data))


@staff.get("/{reference}")
async def project(reference: str, db: Db, actor: StaffOnly) -> ProjectDetail:
    """One project with its team, stages, news and history."""
    return await reading.get(db, actor, reference)


@staff.patch("/{reference}", status_code=204)
async def edit(reference: Reference, data: ProjectEdit, db: Db, actor: ManagersOnly) -> None:
    """Changes the details, dates or budget. Refused if someone else changed them first."""
    await manage.edit(db, actor, reference, data)


@staff.post("/{reference}/status", status_code=204)
async def set_status(reference: Reference, data: StatusInput, db: Db, actor: ManagersOnly) -> None:
    """Plans, starts, pauses, completes or cancels a project."""
    await manage.set_status(db, actor, reference, data.status, data.version)


@staff.post("/{reference}/progress", status_code=204)
async def set_progress(reference: Reference, data: ProgressInput, db: Db, actor: ManagersOnly) -> None:
    """Sets progress by hand with a reason, or returns to the value calculated from the tasks."""
    await manage.set_progress(db, actor, reference, data.progress_pct, data.reason)


@staff.post("/{reference}/archive", status_code=204)
async def archive(reference: Reference, version: Version, db: Db, actor: AdminOnly) -> None:
    """Takes a project out of every list, for the client as well. Nothing is lost."""
    await manage.archive(db, actor, reference, version, True)


@staff.post("/{reference}/restore", status_code=204)
async def restore(reference: Reference, version: Version, db: Db, actor: AdminOnly) -> None:
    """Brings an archived project back."""
    await manage.archive(db, actor, reference, version, False)


@staff.post("/{reference}/delete", status_code=204)
async def erase(reference: Reference, data: DeleteInput, db: Db, actor: AdminOnly) -> None:
    """Deletes a project made by mistake, after typing its reference. Refused once it documents work or money."""
    await manage.erase(db, actor, reference, data.reference, data.version)


@staff.put("/{reference}/members/{employee_id}", status_code=204)
async def set_member(reference: Reference, employee_id: int, data: MemberInput, db: Db, actor: ManagersOnly) -> None:
    """Adds a person to the team or changes their role in it."""
    await parts.set_member(db, actor, reference, employee_id, data.role)


@staff.delete("/{reference}/members/{employee_id}", status_code=204)
async def remove_member(reference: Reference, employee_id: int, db: Db, actor: ManagersOnly) -> None:
    """Takes a person off the team."""
    await parts.remove_member(db, actor, reference, employee_id)


@staff.post("/{reference}/milestones", status_code=204)
async def add_milestone(reference: Reference, data: MilestoneInput, db: Db, actor: ManagersOnly) -> None:
    """Adds a stage."""
    await parts.add_milestone(db, actor, reference, data)


@staff.patch("/{reference}/milestones/{key}", status_code=204)
async def edit_milestone(reference: Reference, key: int, data: MilestoneInput, db: Db, actor: ManagersOnly) -> None:
    """Changes a stage or marks it as reached."""
    await parts.edit_milestone(db, actor, reference, key, data)


@staff.delete("/{reference}/milestones/{key}", status_code=204)
async def remove_milestone(reference: Reference, key: int, db: Db, actor: ManagersOnly) -> None:
    """Removes a stage."""
    await parts.remove_milestone(db, actor, reference, key)


@staff.post("/{reference}/updates", status_code=204)
async def add_update(reference: Reference, data: UpdateInput, db: Db, actor: ManagersOnly) -> None:
    """Writes news about a project, released to the client or kept inside."""
    await parts.add_update(db, actor, reference, data)


@staff.patch("/{reference}/updates/{key}", status_code=204)
async def edit_update(reference: Reference, key: int, data: UpdateInput, db: Db, actor: ManagersOnly) -> None:
    """Changes news, or releases it to the client."""
    await parts.edit_update(db, actor, reference, key, data)


@staff.delete("/{reference}/updates/{key}", status_code=204)
async def remove_update(reference: Reference, key: int, db: Db, actor: ManagersOnly) -> None:
    """Removes news."""
    await parts.remove_update(db, actor, reference, key)


@staff.get("/{reference}/costs")
async def costs(reference: Reference, db: Db, actor: ManagersOnly) -> ProjectCosts:
    """Recorded costs against the budget."""
    return await reading.costs(db, actor, reference)


@staff.post("/{reference}/costs", status_code=204)
async def add_cost(reference: Reference, data: CostInput, db: Db, actor: ManagersOnly) -> None:
    """Records a cost."""
    await parts.add_cost(db, actor, reference, data)


@staff.delete("/{reference}/costs/{key}", status_code=204)
async def remove_cost(reference: Reference, key: int, db: Db, actor: ManagersOnly) -> None:
    """Removes a cost entry."""
    await parts.remove_cost(db, actor, reference, key)


@staff.get("/{reference}/files")
async def project_files(reference: Reference, db: Db, actor: StaffOnly) -> list[StaffDocument]:
    """The files of a project and its tasks."""
    return await documents.of(db, actor, project_id=await files.readable(db, actor, reference))


@staff.post("/{reference}/files", status_code=204, openapi_extra=RAW_BODY)
async def add_file(
    reference: Reference, name: FileName, category: Category, request: Request, db: Db, actor: StaffOnly
) -> None:
    """Adds a file: the plain bytes, with the name in X-File-Name."""
    key = await files.addable(db, actor, reference, category)
    await attach(db, actor, "project", key, name, request.stream(), category, released=False)
