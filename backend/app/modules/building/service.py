"""The 3D model of a project as the database knows it: its parts, the tasks that build them, and their status."""

from pathlib import Path
from typing import Any

from sqlalchemy import delete, select, text, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import storage
from app.core.clock import now
from app.core.errors import AppError, not_found
from app.modules.audit.service import record
from app.modules.auth.actor import Actor
from app.modules.building.models import BuildingModel, Component, ComponentTask
from app.modules.building.schemas import (
    ClientModel,
    ClientPart,
    Comparison,
    ComponentDetail,
    ComponentEdit,
    ComponentRow,
    LinkInput,
    ModelRow,
    ModelView,
    Revision,
)
from app.modules.projects.models import Project, Task
from app.modules.projects.policy import lock_managed, managed_by, visible_to
from app.modules.tasks.reading import rows_of
from app.modules.users.models import User

_COUNTS = text("""
    SELECT s.model_id, s.status, count(*) FROM component_status s
    JOIN building_models m ON m.id = s.model_id AND m.is_current GROUP BY s.model_id, s.status
""")
_PARTS = text("""
    SELECT c.id, c.element_key AS key, c.name, c.category, c.level, s.status, s.completion_pct,
      coalesce((SELECT array_agg(l.task_id ORDER BY l.task_id) FROM component_task_links l WHERE l.component_id = c.id), '{}') AS task_ids
    FROM building_components c JOIN component_status s ON s.component_id = c.id
    WHERE c.model_id = :model ORDER BY c.level DESC, c.category, c.name, c.id
""")  # noqa: E501
_COMPARE = text("""
    WITH old AS (SELECT * FROM building_components WHERE model_id = :current), new AS (SELECT * FROM building_components WHERE model_id = :draft)
    SELECT count(*) FILTER (WHERE old.id IS NOT NULL AND new.id IS NOT NULL) AS kept,
      count(*) FILTER (WHERE old.id IS NULL) AS added, count(*) FILTER (WHERE new.id IS NULL) AS removed,
      coalesce(array_agg(old.name ORDER BY old.name) FILTER (WHERE new.id IS NULL
        AND EXISTS (SELECT 1 FROM component_task_links l WHERE l.component_id = old.id)), '{}') AS removed_with_tasks
    FROM old FULL JOIN new ON new.element_key = old.element_key
""")  # noqa: E501
NO_MODEL = AppError(404, "NO_MODEL", "This project has no building model.")


async def overview(db: AsyncSession, actor: Actor) -> list[ModelRow]:
    counts: dict[int, dict[Any, int]] = {}
    for model, status, number in await db.execute(_COUNTS):
        counts.setdefault(model, {})[status] = number
    rows = await db.execute(
        select(Project, BuildingModel)
        .outerjoin(BuildingModel, (BuildingModel.project_id == Project.id) & BuildingModel.is_current)
        .where(visible_to(actor), Project.archived_at.is_(None))
        .order_by(BuildingModel.id.is_(None), Project.status == "COMPLETED", Project.title)
    )
    return [
        ModelRow(
            reference=p.reference,
            title=p.title,
            location=p.location,
            status=p.status,
            progress_pct=p.progress_pct,
            revision=m.revision if m else None,
            is_demonstration=bool(m and m.is_demonstration),
            counts=counts.get(m.id, {}) if m else {},
        )
        for p, m in rows
    ]


async def _project(db: AsyncSession, actor: Actor, reference: str) -> tuple[Project, bool]:
    row = (
        await db.execute(select(Project, managed_by(actor)).where(Project.reference == reference, visible_to(actor)))
    ).one_or_none()
    if row is None:
        raise not_found()
    return row[0], bool(row[1])


async def _revision(db: AsyncSession, project: int, revision: int | None) -> BuildingModel | None:
    query = select(BuildingModel).where(BuildingModel.project_id == project)
    return await db.scalar(
        query.where(BuildingModel.is_current) if revision is None else query.where(BuildingModel.revision == revision)
    )


async def view(db: AsyncSession, actor: Actor, reference: str, revision: int | None) -> ModelView:
    project, manages = await _project(db, actor, reference)
    # Drafts and history are for the people who run the project.
    if revision is not None and not manages:
        raise not_found()
    model = await _revision(db, project.id, revision)
    if model is None and revision is not None:
        raise not_found()
    current = await _revision(db, project.id, None)
    revisions: list[Revision] = []
    if manages:
        rows = await db.execute(
            select(BuildingModel, User.full_name)
            .outerjoin(User, User.id == BuildingModel.uploaded_by)
            .where(BuildingModel.project_id == project.id)
            .order_by(BuildingModel.revision.desc())
        )
        revisions = [
            Revision.model_validate(
                {name: getattr(m, name) for name in Revision.model_fields if name != "uploaded_by"} | {"uploaded_by": n}
            )
            for m, n in rows
        ]
    parts = await db.execute(_PARTS, {"model": model.id}) if model else []
    compare = None
    if model and current and not model.is_current and model.status == "READY":
        compare = (await db.execute(_COMPARE, {"current": current.id, "draft": model.id})).one()
    return ModelView(
        project_reference=project.reference,
        project_title=project.title,
        revision=model.revision if model else None,
        is_current=bool(model and model.is_current),
        is_demonstration=bool(model and model.is_demonstration),
        released=bool(model and model.released_to_client_at),
        level_names=model.level_names if model else {},
        components=[ComponentRow.model_validate(row, from_attributes=True) for row in parts],
        revisions=revisions,
        comparison=Comparison.model_validate(compare, from_attributes=True) if compare else None,
        can_manage=manages and project.archived_at is None,
    )


def _file(model: BuildingModel | None) -> tuple[Path, BuildingModel]:
    if model is None or model.file_key is None:
        raise NO_MODEL
    path = storage.path_of(model.file_key)
    if not path.is_file():
        raise AppError(410, "FILE_MISSING", "This file is no longer in our storage. Please contact us.")
    return path, model


async def file(db: AsyncSession, actor: Actor, reference: str, revision: int) -> tuple[Path, BuildingModel]:
    project, manages = await _project(db, actor, reference)
    model = await _revision(db, project.id, revision)
    if model is not None and not model.is_current and not manages:
        raise not_found()
    return _file(model)


async def component(db: AsyncSession, actor: Actor, reference: str, key: int) -> ComponentDetail:
    project, _ = await _project(db, actor, reference)
    row = (
        await db.execute(
            text("""
                SELECT c.id, c.element_key AS key, c.name, c.category, c.level, s.status, s.completion_pct
                FROM building_components c JOIN component_status s ON s.component_id = c.id
                WHERE c.id = :id AND c.project_id = :project
            """),
            {"id": key, "project": project.id},
        )
    ).one_or_none()
    if row is None:
        raise not_found()
    tasks = await rows_of(
        db, actor, Task.id.in_(select(ComponentTask.task_id).where(ComponentTask.component_id == key))
    )
    done = [t.completed_on for t in tasks]
    return ComponentDetail(
        **row._mapping,
        planned_start=min((t.start_date for t in tasks if t.start_date), default=None),
        planned_end=max((t.deadline for t in tasks if t.deadline), default=None),
        completed_on=max(d for d in done if d) if done and all(done) else None,
        tasks=tasks,
    )


async def _chosen(db: AsyncSession, project: int, keys: list[int]) -> set[int]:
    query = select(Component.id).where(Component.project_id == project, Component.id.in_(keys))
    found = set(await db.scalars(query))
    if found != set(keys):
        raise not_found()
    return found


async def link(db: AsyncSession, actor: Actor, reference: str, data: LinkInput) -> None:
    project = await lock_managed(db, actor, reference)
    chosen = await _chosen(db, project.id, data.components)
    if not await db.scalar(select(Task.id).where(Task.id == data.task_id, Task.project_id == project.id)):
        raise not_found()
    if data.linked:
        rows = [{"component_id": c, "task_id": data.task_id, "project_id": project.id} for c in chosen]
        await db.execute(insert(ComponentTask).on_conflict_do_nothing(), rows)
    else:
        await db.execute(
            delete(ComponentTask).where(ComponentTask.component_id.in_(chosen), ComponentTask.task_id == data.task_id)
        )
    kind = "model.linked" if data.linked else "model.unlinked"
    record(db, kind, actor.user_id, ("project", project.id), task=data.task_id, parts=len(chosen))
    await db.commit()


async def edit(db: AsyncSession, actor: Actor, reference: str, data: ComponentEdit) -> None:
    project = await lock_managed(db, actor, reference)
    chosen = await _chosen(db, project.id, data.components)
    values = data.model_dump(include={"name", "category", "level"}, exclude_none=True)
    if not values:
        return
    await db.execute(update(Component).where(Component.id.in_(chosen)).values(**values, edited=True))
    record(db, "model.parts_edited", actor.user_id, ("project", project.id), parts=len(chosen), **values)
    await db.commit()


async def release(db: AsyncSession, actor: Actor, reference: str, released: bool) -> None:
    project = await lock_managed(db, actor, reference)
    model = await _revision(db, project.id, None)
    if model is None:
        raise NO_MODEL
    if (model.released_to_client_at is not None) == released:
        return
    model.released_to_client_at = now() if released else None
    record(db, "model.released" if released else "model.withheld", actor.user_id, ("project", project.id))
    await db.commit()


async def publish(db: AsyncSession, actor: Actor, reference: str, revision: int) -> None:
    """Makes a revision the current one. Parts with the same key keep their tasks and the corrections made to them."""
    project = await lock_managed(db, actor, reference)
    model, current = await _revision(db, project.id, revision), await _revision(db, project.id, None)
    if model is None:
        raise not_found()
    if model.status != "READY":
        raise AppError(409, "MODEL_NOT_READY", "This revision cannot be used yet.")
    if model.is_current:
        return
    if current is not None:
        same = {"old": current.id, "new": model.id}
        await db.execute(
            text("""
                UPDATE building_components new SET name = old.name, category = old.category, level = old.level, edited = true
                FROM building_components old
                WHERE new.model_id = :new AND old.model_id = :old AND old.element_key = new.element_key AND old.edited AND NOT new.edited
            """),  # noqa: E501
            same,
        )
        await db.execute(
            text("""
                INSERT INTO component_task_links (component_id, task_id, project_id)
                SELECT new.id, l.task_id, l.project_id FROM building_components old
                JOIN component_task_links l ON l.component_id = old.id
                JOIN building_components new ON new.element_key = old.element_key AND new.model_id = :new
                WHERE old.model_id = :old ON CONFLICT DO NOTHING
            """),
            same,
        )
        current.is_current, model.released_to_client_at = False, current.released_to_client_at
        # Two current revisions are never allowed, not even for a moment.
        await db.flush()
    model.is_current = True
    record(db, "model.published", actor.user_id, ("project", project.id), revision=revision)
    await db.commit()


async def for_client(db: AsyncSession, actor: Actor, reference: str) -> BuildingModel:
    model = await db.scalar(
        select(BuildingModel)
        .join(Project, Project.id == BuildingModel.project_id)
        .where(
            Project.reference == reference,
            visible_to(actor),
            BuildingModel.is_current,
            BuildingModel.released_to_client_at.is_not(None),
        )
    )
    if model is None:
        raise NO_MODEL
    return model


async def client_view(db: AsyncSession, actor: Actor, reference: str) -> ClientModel:
    model = await for_client(db, actor, reference)
    parts = await db.execute(_PARTS, {"model": model.id})

    def part(row: Any) -> ClientPart:
        done = row.completion_pct
        status = "NOT_LINKED" if row.status == "NOT_LINKED" else "COMPLETED" if row.status == "COMPLETED" else None
        return ClientPart(
            key=row.key, name=row.name, category=row.category, level=row.level, completion_pct=done,
            status=status or ("NOT_STARTED" if not done else "IN_PROGRESS"),
        )  # fmt: skip

    return ClientModel(
        revision=model.revision,
        is_demonstration=model.is_demonstration,
        level_names=model.level_names,
        parts=[part(row) for row in parts],
    )


async def client_file(db: AsyncSession, actor: Actor, reference: str) -> tuple[Path, BuildingModel]:
    return _file(await for_client(db, actor, reference))
