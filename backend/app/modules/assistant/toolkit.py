"""What a tool is. The model chooses one and fills in its input; everything else is decided here."""

from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from datetime import date, datetime
from decimal import Decimal
from typing import Any, Literal

from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.inputs import Input
from app.modules.auth.actor import Actor

Risk = Literal["READ", "ROUTINE", "APPROVAL"]
MANAGERS = frozenset({"ADMIN", "PROJECT_MANAGER"})
ADMIN = frozenset({"ADMIN"})
CLIENT = frozenset({"CLIENT"})
# The model sees this many rows of a longer list, and how many there are in all.
ROWS = 25


@dataclass(frozen=True)
class Context:
    """Who is acting. It comes from the session, never from the model."""

    db: AsyncSession
    actor: Actor
    language: str = "en"
    conversation_id: int | None = None
    # The record's version when an approval was asked for. Set only while an approved action is carried out.
    version: int | None = None


class Result(BaseModel):
    """The same shape for every tool. The model reads it, and the screen draws its card from it."""

    facts: dict[str, Any] = {}
    rows: list[dict[str, Any]] = []
    # How many records match, when only the first are listed.
    total: int | None = None
    # A page of the website that shows the same thing: name, /key and ?filters.
    link: str | None = None
    # PRELIMINARY and the like. The screen has a fixed sentence for each.
    notes: list[str] = []


class Preview(BaseModel):
    """What a person is asked to agree to, taken from the records and not from the model's wording."""

    title: str
    reference: str | None = None
    link: str | None = None
    # Each line is a field with its value now and the value it would get.
    changes: list[dict[str, Any]] = []
    reason: str | None = None
    version: int | None = None


Run = Callable[[Context, Any], Awaitable[Result]]
Look = Callable[[Context, Any], Awaitable[Preview]]


@dataclass(frozen=True)
class Tool:
    name: str
    description: str
    input: type[Input]
    run: Run
    roles: frozenset[str]
    risk: Risk = "READ"
    # Shown before a person decides. Approvals always have one, and so does everything a client sends.
    preview: Look | None = None

    def definition(self) -> dict[str, Any]:
        """Inputs are short, so the API may check each one before it reaches us. We validate them again anyway."""
        from anthropic import transform_schema

        return {"name": self.name, "description": self.description, "input_schema": transform_schema(self.input)}


@dataclass
class Registry:
    tools: dict[str, Tool] = field(default_factory=dict)

    def tool(self, input: type[Input], roles: frozenset[str], risk: Risk = "READ", preview: Look | None = None) -> Any:
        """The function's name is the tool's name, and its docstring is what the model is told."""

        def add(run: Run) -> Run:
            assert risk != "APPROVAL" or preview, "an approval shows what it is about"
            name = run.__name__
            self.tools[name] = Tool(name, " ".join((run.__doc__ or "").split()), input, run, roles, risk, preview)
            return run

        return add


registry = Registry()
tool = registry.tool


def plain(value: Any) -> Any:
    """Values as JSON writes them. Amounts stay exact, as text."""
    if isinstance(value, Decimal):
        return format(value, "f")
    if isinstance(value, datetime | date):
        return value.isoformat()
    if isinstance(value, BaseModel):
        return plain(value.model_dump())
    if isinstance(value, dict):
        return {key: plain(v) for key, v in value.items()}
    if isinstance(value, list | tuple | set | frozenset):
        return [plain(v) for v in value]
    return value


def pick(row: BaseModel, *names: str, **renamed: str) -> dict[str, Any]:
    """Some fields of a record, a few under another name. Leaves out what is empty."""
    wanted = {name: name for name in names} | renamed
    found = {new: getattr(row, old) for new, old in wanted.items()}
    return {name: value for name, value in found.items() if value is not None}


class Nothing(Input):
    """For tools that need no input."""
