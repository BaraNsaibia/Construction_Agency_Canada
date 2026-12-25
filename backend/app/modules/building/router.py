from typing import Annotated

from fastapi import APIRouter, Query, Request
from fastapi.responses import FileResponse

from app.core.db import Db
from app.core.inputs import Reference
from app.modules.auth.actor import ClientOnly, ManagersOnly, StaffOnly
from app.modules.building import imports, service
from app.modules.building.models import BuildingModel
from app.modules.building.schemas import (
    ClientModel,
    ComponentDetail,
    ComponentEdit,
    Imported,
    LinkInput,
    ModelRow,
    ModelView,
    ReleaseInput,
)
from app.modules.documents.router import RAW_BODY, FileName

staff = APIRouter(tags=["Building models, staff"])
portal = APIRouter(prefix="/portal/projects/{reference}/model", tags=["Client portal"])
Revision = Annotated[int | None, Query(ge=1, description="Without it, the current revision")]


def _send(model: BuildingModel, path: object) -> FileResponse:
    return FileResponse(path, media_type="model/gltf-binary", filename=f"{model.name}.glb")  # type: ignore[arg-type]


@staff.get("/models")
async def models(db: Db, actor: StaffOnly) -> list[ModelRow]:
    """Projects with a building model, and how their parts stand."""
    return await service.overview(db, actor)


@staff.get("/projects/{reference}/model")
async def model(reference: Reference, db: Db, actor: StaffOnly, revision: Revision = None) -> ModelView:
    """The building model: revisions, parts, their tasks and their state."""
    return await service.view(db, actor, reference, revision)


@staff.get("/projects/{reference}/model/revisions/{revision}/file", response_class=FileResponse)
async def model_file(reference: Reference, revision: int, db: Db, actor: StaffOnly) -> FileResponse:
    """The 3D file of a revision."""
    path, row = await service.file(db, actor, reference, revision)
    return _send(row, path)


@staff.post("/projects/{reference}/model/files", status_code=202, openapi_extra=RAW_BODY)
async def upload(reference: Reference, request: Request, name: FileName, db: Db, actor: ManagersOnly) -> Imported:
    """A GLB is ready at once. An IFC file is converted in the background."""
    return await imports.upload(db, actor, reference, name, request.stream())


@staff.post("/projects/{reference}/model/revisions/{revision}/publish", status_code=204)
async def publish(reference: Reference, revision: int, db: Db, actor: ManagersOnly) -> None:
    """Makes a revision the current one. Parts with the same key keep their tasks."""
    await service.publish(db, actor, reference, revision)


@staff.delete("/projects/{reference}/model/revisions/{revision}", status_code=204)
async def discard(reference: Reference, revision: int, db: Db, actor: ManagersOnly) -> None:
    """Deletes a revision that is not the current one."""
    await imports.discard(db, actor, reference, revision)


@staff.put("/projects/{reference}/model/release", status_code=204)
async def release(reference: Reference, data: ReleaseInput, db: Db, actor: ManagersOnly) -> None:
    """Shows the model to the client, or takes it back."""
    await service.release(db, actor, reference, data.released)


@staff.post("/projects/{reference}/model/links", status_code=204)
async def link(reference: Reference, data: LinkInput, db: Db, actor: ManagersOnly) -> None:
    """Links chosen parts to a task, or unlinks them."""
    await service.link(db, actor, reference, data)


@staff.patch("/projects/{reference}/model/components", status_code=204)
async def edit_components(reference: Reference, data: ComponentEdit, db: Db, actor: ManagersOnly) -> None:
    """Corrects the name, kind or level of chosen parts."""
    await service.edit(db, actor, reference, data)


@staff.get("/projects/{reference}/model/components/{component_id}")
async def component(reference: Reference, component_id: int, db: Db, actor: StaffOnly) -> ComponentDetail:
    """One building part with its tasks, people and dates."""
    return await service.component(db, actor, reference, component_id)


@portal.get("")
async def my_model(reference: Reference, db: Db, actor: ClientOnly) -> ClientModel:
    """The released building model with the state of each part, without names or internal tasks."""
    return await service.client_view(db, actor, reference)


@portal.get("/file", response_class=FileResponse)
async def my_model_file(reference: Reference, db: Db, actor: ClientOnly) -> FileResponse:
    """The 3D file of the released model."""
    path, row = await service.client_file(db, actor, reference)
    return _send(row, path)
