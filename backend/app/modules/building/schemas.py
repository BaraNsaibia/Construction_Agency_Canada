from datetime import date, datetime
from typing import Annotated, Literal

from pydantic import BaseModel, Field, StringConstraints

from app.core.inputs import Input, Title
from app.modules.projects.schemas import ProjectStatus
from app.modules.tasks.schemas import TaskRow

ComponentState = Literal["NOT_LINKED", "NOT_STARTED", "IN_PROGRESS", "DELAYED", "BLOCKED", "COMPLETED"]
ModelState = Literal["CONVERTING", "READY", "FAILED"]
Kind = Annotated[str, StringConstraints(pattern=r"^[a-z]{1,30}$")]
Chosen = Annotated[list[int], Field(min_length=1, max_length=20_000)]


class ModelRow(BaseModel):
    """A project in the list of the command centre. Without a model, the counts are empty."""

    reference: str
    title: str
    location: str
    status: ProjectStatus
    progress_pct: float
    revision: int | None
    is_demonstration: bool
    counts: dict[ComponentState, int]


class ComponentRow(BaseModel):
    id: int
    # Name of the part in the model file.
    key: str
    name: str
    category: str
    level: int
    status: ComponentState
    completion_pct: float | None
    task_ids: list[int]


class ModelReport(BaseModel):
    """What the import found. Compared with the current revision, by the keys of the parts."""

    # Why the file could not be used.
    problem: str | None = None
    parts: int = 0
    unnamed: int = 0
    duplicates: list[str] = []
    # Parts whose kind or level was guessed from their name.
    guessed: int = 0


class Comparison(BaseModel):
    kept: int
    added: int
    removed: int
    # Parts that disappear although work is linked to them.
    removed_with_tasks: list[str]


class Revision(BaseModel):
    revision: int
    status: ModelState
    is_current: bool
    original_name: str | None
    size_bytes: int | None
    uploaded_by: str | None
    created_at: datetime
    report: ModelReport


class ModelView(BaseModel):
    project_reference: str
    project_title: str
    # Null when the project has no model yet.
    revision: int | None
    is_current: bool
    is_demonstration: bool
    released: bool
    level_names: dict[str, str]
    components: list[ComponentRow]
    # Only for people who run the project: earlier revisions and drafts, and what a draft would change.
    revisions: list[Revision]
    comparison: Comparison | None
    can_manage: bool


class ComponentDetail(BaseModel):
    id: int
    key: str
    name: str
    category: str
    level: int
    status: ComponentState
    completion_pct: float | None
    # First planned start and last planned end of its tasks.
    planned_start: date | None
    planned_end: date | None
    # Set once every task is completed.
    completed_on: date | None
    tasks: list[TaskRow]


class LinkInput(Input):
    components: Chosen
    task_id: int
    linked: bool = True


class ComponentEdit(Input):
    """What is sent changes, for all the chosen parts."""

    components: Chosen
    name: Title | None = None
    category: Kind | None = None
    level: Annotated[int, Field(ge=-20, le=200)] | None = None


class ReleaseInput(Input):
    released: bool


class Imported(BaseModel):
    revision: int
    status: ModelState


class ClientPart(BaseModel):
    key: str
    name: str
    category: str
    level: int
    # From the work done. Whether something is late or blocked is for the team to tell.
    status: Literal["NOT_LINKED", "NOT_STARTED", "IN_PROGRESS", "COMPLETED"]
    completion_pct: float | None


class ClientModel(BaseModel):
    revision: int
    is_demonstration: bool
    level_names: dict[str, str]
    parts: list[ClientPart]
