from datetime import date, datetime
from typing import Any, Literal

from pydantic import BaseModel

from app.core.inputs import Body, Input
from app.modules.assistant.agents import AgentKey
from app.modules.assistant.toolkit import Preview, Result, Risk

Outcome = Literal[
    "SUCCEEDED", "FAILED", "REFUSED", "AWAITING_APPROVAL", "REJECTED", "EXPIRED", "AWAITING_CONFIRMATION", "DECLINED"
]  # fmt: skip
ReportKind = Literal["project", "estimation", "business"]


class Assistant(BaseModel):
    # Without a key the assistants cannot answer, and the screen says so.
    configured: bool
    agents: list[AgentKey]


class Action(BaseModel):
    """What really happened, from the log."""

    id: int
    agent: AgentKey
    tool: str
    risk: Risk
    outcome: Outcome
    summary: Preview | None
    result: Result | None
    error_code: str | None
    error: str | None
    by: str
    approval_id: int | None
    decided_by: str | None
    decided_at: datetime | None
    expires_at: datetime | None
    conversation_id: int | None
    created_at: datetime


class NewConversation(Input):
    agent: AgentKey


class ConversationRow(BaseModel):
    id: int
    agent: AgentKey
    title: str | None
    updated_at: datetime


class Turn(BaseModel):
    """One message as the person sees it. The steps of an answer stand where they were taken."""

    id: int
    role: Literal["user", "assistant"]
    text: str
    actions: list[Action]
    problem: str | None
    created_at: datetime


class Conversation(ConversationRow):
    busy: bool
    turns: list[Turn]


class Question(Input):
    text: Body


class ReportRow(BaseModel):
    id: int
    kind: ReportKind
    title: str
    project_reference: str | None
    request_reference: str | None
    period_start: date | None
    period_end: date | None
    created_by: str
    created_at: datetime


class Section(BaseModel):
    name: str
    rows: list[dict[str, Any]]


class Report(ReportRow):
    commentary: str
    facts: dict[str, Any]
    sections: list[Section]
    notes: list[str]
