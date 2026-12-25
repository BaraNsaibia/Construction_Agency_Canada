from datetime import datetime

from sqlalchemy import ForeignKey, Identity, LargeBinary, func
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base, Timestamp


class Document(Base):
    __tablename__ = "documents"
    id: Mapped[int] = mapped_column(Identity(always=True), primary_key=True)
    project_id: Mapped[int | None] = mapped_column(ForeignKey("projects.id"))
    request_id: Mapped[int | None] = mapped_column(ForeignKey("service_requests.id"))
    complaint_id: Mapped[int | None] = mapped_column(ForeignKey("complaints.id"))
    task_id: Mapped[int | None] = mapped_column(ForeignKey("tasks.id"))
    uploaded_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    category: Mapped[str]
    title: Mapped[str]
    original_name: Mapped[str]
    storage_key: Mapped[str]
    mime_type: Mapped[str]
    size_bytes: Mapped[int]
    sha256: Mapped[bytes] = mapped_column(LargeBinary)
    released_to_client_at: Mapped[datetime | None] = mapped_column(Timestamp)
    created_at: Mapped[datetime] = mapped_column(Timestamp, server_default=func.now())
