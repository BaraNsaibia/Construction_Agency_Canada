"""The Hillcrest model: its file, its parts and the tasks that build them. Running it again adds only what is missing."""

import shutil
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from typing import Any

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import storage
from app.seed_data.hillcrest import TASKS
from app.seed_data.insert import insert

FILE = Path(__file__).parent / "files" / "hillcrest.glb"
KEY = "seed/hillcrest.glb"


async def is_complete(db: AsyncSession) -> bool:
    """Also true when the demonstration project was removed: it does not come back."""
    found = await db.scalar(
        text("""
            SELECT 1 FROM building_models m JOIN projects p ON p.id = m.project_id
            WHERE p.slug = 'hillcrest' AND m.is_demonstration AND m.file_key <> :key
        """),
        {"key": KEY},
    )
    return found is None


async def fill_model(db: AsyncSession, parts: list[dict[str, Any]]) -> None:
    project = await db.scalar(text("SELECT id FROM projects WHERE slug = 'hillcrest' AND is_demonstration"))
    target = storage.path_of(KEY)
    target.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(FILE, target)
    size = target.stat().st_size

    model = await db.scalar(
        text("""
            UPDATE building_models SET file_key = :key, original_name = 'hillcrest.glb', size_bytes = :size
            WHERE project_id = :project AND is_demonstration RETURNING id
        """),
        {"key": KEY, "size": size, "project": project},
    ) or await insert(
        db, "building_models", project_id=project, name="Hillcrest House", file_key=KEY, original_name="hillcrest.glb",
        size_bytes=size, is_current=True, is_demonstration=True, released_to_client_at=datetime.now(UTC),
    )  # fmt: skip
    known = set(await db.scalars(text("SELECT element_key FROM building_components WHERE model_id = :m"), {"m": model}))
    added = [
        (part, await insert(db, "building_components", model_id=model, project_id=project, element_key=part["key"], name=part["key"], category=part["category"], level=part["level"]))
        for part in parts
        if part["key"] not in known
    ]  # fmt: skip

    people = {
        role: employee
        for employee, role in await db.execute(
            text("SELECT employee_id, role FROM project_members WHERE project_id = :project"), {"project": project}
        )
    }
    today = date.today()
    tasks: list[int] = []
    for t in TASKS:
        task = await db.scalar(
            text("SELECT id FROM tasks WHERE project_id = :project AND name = :name"),
            {"project": project, "name": t.name},
        )
        new = task is None
        if task is None:
            end = today + timedelta(days=t.end)
            task = await insert(
                db, "tasks", project_id=project, name=t.name, status=t.status, priority=t.priority,
                assignee_id=people.get("MEMBER" if t.client_visible else "MANAGER"),
                blocked_reason="The windows have not arrived." if t.status == "BLOCKED" else None,
                start_date=today + timedelta(days=t.start), deadline=end,
                completed_on=end if t.status == "COMPLETED" else None, completion_pct=t.percent,
                client_visible=t.client_visible, estimated_hours=t.hours,
            )  # fmt: skip
        links = [
            {"c": key, "t": task, "p": project}
            for part, key in added
            for kind, low, high in t.parts
            if part["category"] == kind and low <= part["level"] <= high
        ]
        if links:
            await db.execute(
                text("INSERT INTO component_task_links (component_id, task_id, project_id) VALUES (:c, :t, :p)"), links
            )
        for earlier in t.after if new else ():
            await db.execute(
                text("INSERT INTO task_dependencies (predecessor_id, successor_id, project_id) VALUES (:a, :b, :p)"),
                {"a": tasks[earlier], "b": task, "p": project},
            )
        tasks.append(task)
