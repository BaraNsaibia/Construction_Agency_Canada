from datetime import datetime

from sqlalchemy import ForeignKey, Identity, func
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base, Timestamp


class Rating(Base):
    """One for each project, by its own client. The database takes a changed rating off the website."""

    __tablename__ = "project_ratings"
    id: Mapped[int] = mapped_column(Identity(always=True), primary_key=True)
    project_id: Mapped[int] = mapped_column(ForeignKey("projects.id"))
    client_id: Mapped[int] = mapped_column(ForeignKey("clients.id"))
    stars: Mapped[int]
    comment: Mapped[str | None]
    language: Mapped[str]
    may_publish: Mapped[bool] = mapped_column(default=False)
    public_name: Mapped[str | None]
    rated_at: Mapped[datetime] = mapped_column(Timestamp, server_default=func.now())
    published_at: Mapped[datetime | None] = mapped_column(Timestamp)
    published_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    is_demonstration: Mapped[bool] = mapped_column(default=False)
    version: Mapped[int] = mapped_column(server_default="1")
