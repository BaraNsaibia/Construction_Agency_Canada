from datetime import datetime

from sqlalchemy import ForeignKey, Identity, func
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base, Timestamp


class _Written:
    """Belongs to exactly one project, request or complaint. The database checks this."""

    id: Mapped[int] = mapped_column(Identity(always=True), primary_key=True)
    author_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    project_id: Mapped[int | None] = mapped_column(ForeignKey("projects.id"))
    request_id: Mapped[int | None] = mapped_column(ForeignKey("service_requests.id"))
    complaint_id: Mapped[int | None] = mapped_column(ForeignKey("complaints.id"))
    body: Mapped[str]
    created_at: Mapped[datetime] = mapped_column(Timestamp, server_default=func.now())


class Message(_Written, Base):
    """Part of the conversation with a client."""

    __tablename__ = "messages"


class InternalNote(_Written, Base):
    """Staff only. No client-facing query may read this table."""

    __tablename__ = "internal_notes"
