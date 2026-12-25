from datetime import datetime
from typing import Any

from sqlalchemy import BigInteger, ForeignKey, Identity, SmallInteger, func, select
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base, Timestamp


class BuildingModel(Base):
    """One revision of the 3D model of a project. At most one is current. The others are drafts or history."""

    __tablename__ = "building_models"
    id: Mapped[int] = mapped_column(Identity(always=True), primary_key=True)
    project_id: Mapped[int] = mapped_column(ForeignKey("projects.id"))
    name: Mapped[str]
    file_key: Mapped[str | None]
    revision: Mapped[int]
    is_current: Mapped[bool] = mapped_column(default=False)
    is_demonstration: Mapped[bool] = mapped_column(default=False)
    released_to_client_at: Mapped[datetime | None] = mapped_column(Timestamp)
    uploaded_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    status: Mapped[str] = mapped_column(default="READY")
    original_name: Mapped[str | None]
    source_key: Mapped[str | None]
    size_bytes: Mapped[int | None] = mapped_column(BigInteger)
    level_names: Mapped[dict[str, str]] = mapped_column(JSONB, default=dict)
    report: Mapped[dict[str, Any]] = mapped_column(JSONB, default=dict)
    created_at: Mapped[datetime] = mapped_column(Timestamp, server_default=func.now())


class Component(Base):
    __tablename__ = "building_components"
    id: Mapped[int] = mapped_column(Identity(always=True), primary_key=True)
    model_id: Mapped[int] = mapped_column(ForeignKey("building_models.id"))
    project_id: Mapped[int]
    element_key: Mapped[str]
    name: Mapped[str]
    category: Mapped[str]
    level: Mapped[int] = mapped_column(SmallInteger)
    edited: Mapped[bool] = mapped_column(default=False)


class ComponentTask(Base):
    __tablename__ = "component_task_links"
    component_id: Mapped[int] = mapped_column(ForeignKey("building_components.id"), primary_key=True)
    task_id: Mapped[int] = mapped_column(ForeignKey("tasks.id"), primary_key=True)
    project_id: Mapped[int]


async def files_of(db: AsyncSession, project_id: int) -> list[str]:
    """Every stored file of a project's models, to remove once the project is gone."""
    columns = (BuildingModel.file_key, BuildingModel.source_key)
    rows = await db.execute(select(*columns).where(BuildingModel.project_id == project_id))
    return [key for row in rows for key in row if key]
