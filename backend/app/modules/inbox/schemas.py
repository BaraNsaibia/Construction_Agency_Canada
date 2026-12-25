from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, StringConstraints

from app.core.inputs import Body, Email, Input, Language, Name, Phone, Place
from app.core.paging import Page

Kind = Literal["REQUEST", "QUESTION"]
# A quote request has a number of its own. A question is named after its row.
Reference = Annotated[str, StringConstraints(pattern=r"^(REQ-\d{4}-\d{4,12}|Q-[1-9]\d{0,14})$")]


class RequestInput(Input):
    contact_name: Name
    contact_email: Email
    contact_phone: Phone | None = None
    service: Annotated[str, StringConstraints(pattern=r"^[a-z-]{1,40}$")]
    location: Place
    description: Body
    language: Language = "en"


class QuestionInput(Input):
    name: Name
    email: Email
    phone: Phone | None = None
    message: Body


class Receipt(BaseModel):
    reference: str


class Message(BaseModel):
    reference: str
    kind: Kind
    name: str
    email: str
    phone: str | None
    # Only a quote request names a service and a place.
    service_en: str | None
    service_fr: str | None
    location: str | None
    message: str
    created_at: datetime
    handled_at: datetime | None
    handled_by: str | None
    is_demonstration: bool


class Inbox(Page[Message]):
    # Of both kinds, whatever the list shows at the moment.
    waiting: int


class HandledInput(Input):
    handled: bool
