from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, StringConstraints

from app.core.inputs import Input, Reference


class NotificationOut(BaseModel):
    id: int
    kind: str
    entity_type: str | None
    params: dict[str, str]
    read_at: datetime | None
    created_at: datetime


class Unread(BaseModel):
    count: int


class ReadInput(Input):
    entity: Literal["project", "request", "complaint", "reservation", "contact", "task"] | None = None
    # Tasks have a number and no reference.
    reference: Reference | Annotated[str, StringConstraints(pattern=r"^\d{1,18}$")] | None = None
