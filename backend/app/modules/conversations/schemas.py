from datetime import datetime
from typing import Literal

from pydantic import BaseModel

from app.core.inputs import Body, Input


class MessageInput(Input):
    body: Body


class MessageOut(BaseModel):
    id: int
    mine: bool
    from_team: bool
    author: str
    body: str
    created_at: datetime


class Thread(BaseModel):
    kind: Literal["project", "request", "complaint"]
    reference: str
    title: str
    last_message: str
    last_from_team: bool
    last_at: datetime
    unread: bool
