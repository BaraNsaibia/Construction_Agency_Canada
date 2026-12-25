"""New revisions of a building model. A file is checked, or converted, and then waits as a draft until somebody who runs
the project has looked at it and makes it the current one."""

import asyncio
import logging
import subprocess
import sys
from collections.abc import AsyncIterator
from datetime import timedelta
from pathlib import Path, PurePath
from typing import Any

from sqlalchemy import delete, func, insert, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import storage
from app.core.errors import AppError, not_found
from app.core.rate_limit import limit
from app.modules.audit.service import record
from app.modules.auth.actor import Actor
from app.modules.building.glb import BadModel, Inspection, inspect
from app.modules.building.models import BuildingModel, Component
from app.modules.building.schemas import Imported
from app.modules.documents.service import clean_name
from app.modules.projects.policy import lock_managed
from app.worker.queue import enqueue

LIMIT = 15 * 60  # seconds a conversion may take
log = logging.getLogger(__name__)


def report_of(found: Inspection) -> dict[str, Any]:
    return {
        "parts": len(found.parts),
        "unnamed": found.unnamed,
        "duplicates": sorted(set(found.duplicates))[:50],
        "guessed": found.guessed,
    }


async def fill(db: AsyncSession, model: BuildingModel, found: Inspection) -> None:
    model.report, model.level_names = report_of(found), found.level_names
    rows = [
        {
            "model_id": model.id, "project_id": model.project_id, "element_key": p.key, "name": p.name,
            "category": p.category, "level": p.level,
        }
        for p in found.parts
    ]  # fmt: skip
    await db.execute(insert(Component), rows)


async def upload(db: AsyncSession, actor: Actor, reference: str, name: str, chunks: AsyncIterator[bytes]) -> Imported:
    await lock_managed(db, actor, reference)
    await limit("model", str(actor.user_id), 30, timedelta(hours=1))
    # A slow upload must not hold a database connection.
    await db.rollback()
    file = await storage.save(chunks, storage.MODELS, storage.MAX_MODEL)
    try:
        found = None
        if file.extension == "glb":
            try:
                found = await asyncio.to_thread(inspect, storage.path_of(file.key))
            except BadModel as problem:
                raise AppError(422, f"MODEL_{problem.code}", "This model cannot be used.") from problem
        project = await lock_managed(db, actor, reference)
        last = select(func.max(BuildingModel.revision)).where(BuildingModel.project_id == project.id)
        title = clean_name(name, file.extension)
        model = BuildingModel(
            project_id=project.id,
            name=PurePath(title).stem[:160],
            file_key=file.key if found else None,
            source_key=None if found else file.key,
            revision=(await db.scalar(last) or 0) + 1,
            status="READY" if found else "CONVERTING",
            original_name=title,
            size_bytes=file.size,
            uploaded_by=actor.user_id,
            level_names={},
            report={},
        )
        db.add(model)
        await db.flush()
        if found:
            await fill(db, model, found)
        else:
            from app.worker.tasks import convert_model

            await enqueue(db, convert_model, model_id=model.id)
        record(db, "model.uploaded", actor.user_id, ("project", project.id), revision=model.revision, name=title)
        await db.commit()
    except BaseException:
        storage.remove(file.key)
        raise
    return Imported(revision=model.revision, status=model.status)


def _convert(source: Path, target: Path) -> str | None:
    """The code of what went wrong, or nothing."""
    command = [sys.executable, "-m", "app.modules.building.ifc", str(source), str(target)]
    try:
        done = subprocess.run(command, capture_output=True, text=True, timeout=LIMIT, check=False)  # noqa: S603
    except subprocess.TimeoutExpired:
        return "TOO_SLOW"
    if done.returncode == 3:
        return done.stdout.strip()
    if done.returncode:
        log.error("IFC conversion ended with %s: %s", done.returncode, done.stderr[-2000:])
        return "NOT_CONVERTED"
    return None


async def convert(db: AsyncSession, key: int) -> None:
    model = await db.get(BuildingModel, key)
    if model is None or model.status != "CONVERTING" or model.source_key is None:
        return
    source, target_key = model.source_key, f"{model.source_key.removesuffix('.ifc')}.glb"
    # Converting takes minutes. No connection is held meanwhile.
    await db.rollback()
    target, found = storage.path_of(target_key), None
    problem = await asyncio.to_thread(_convert, storage.path_of(source), target)
    if problem is None:
        try:
            found = await asyncio.to_thread(inspect, target)
        except BadModel as bad:
            problem = bad.code
    model = await db.scalar(select(BuildingModel).where(BuildingModel.id == key).with_for_update())
    if model is None or model.status != "CONVERTING":
        # Discarded in the meantime.
        storage.remove(target_key)
        return
    if found:
        model.status, model.file_key = "READY", target_key
        await fill(db, model, found)
    else:
        storage.remove(target_key)
        model.status, model.report = "FAILED", {"problem": problem}
    record(db, "model.converted", None, ("project", model.project_id), revision=model.revision, problem=problem)
    await db.commit()


async def discard(db: AsyncSession, actor: Actor, reference: str, revision: int) -> None:
    project = await lock_managed(db, actor, reference)
    model = await db.scalar(
        select(BuildingModel).where(BuildingModel.project_id == project.id, BuildingModel.revision == revision)
    )
    if model is None:
        raise not_found()
    if model.is_current:
        raise AppError(409, "MODEL_IS_CURRENT", "The current revision cannot be deleted. Publish another one first.")
    files = [k for k in (model.file_key, model.source_key) if k]
    await db.execute(delete(BuildingModel).where(BuildingModel.id == model.id))
    record(db, "model.discarded", actor.user_id, ("project", project.id), revision=revision)
    await db.commit()
    for key in files:
        storage.remove(key)
