from datetime import datetime
from typing import Annotated, Literal, Self

from pydantic import AfterValidator, BaseModel, Field, StringConstraints, model_validator

from app.core.inputs import Input, Note, one_line

Stars = Annotated[int, Field(ge=1, le=5, strict=True)]
PublicName = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=60), AfterValidator(one_line)
]
Language = Literal["en", "fr"]
RatingState = Literal["waiting", "published", "private"]


class RatingInput(Input):
    stars: Stars
    comment: Note | None = None
    # Of the page it was written on.
    language: Language
    # Consent to show it on the website, and the name to show there. Without consent only the company reads it.
    may_publish: bool = False
    public_name: PublicName | None = None

    @model_validator(mode="after")
    def named_when_public(self) -> Self:
        if self.may_publish and not self.public_name:
            raise ValueError("choose the name to show on the website")
        return self


class ClientRating(BaseModel):
    stars: Stars
    comment: str | None
    may_publish: bool
    public_name: str | None
    rated_at: datetime
    is_published: bool


class PublicRating(BaseModel):
    """What the website shows: only with the client's consent, and once an administrator has read it."""

    stars: Stars
    comment: str | None
    language: Language
    name: str
    rated_at: datetime
    is_demonstration: bool


class ProjectRating(BaseModel):
    """A rating as the people who run the project see it."""

    id: int
    stars: Stars
    comment: str | None
    language: Language
    may_publish: bool
    public_name: str | None
    rated_at: datetime
    published_at: datetime | None
    is_demonstration: bool
    version: int


class StaffRating(ProjectRating):
    client_name: str
    project_reference: str
    project_title: str
    # A rating appears beside its project, so the project has to be on the website first.
    project_is_public: bool


class RatingSummary(BaseModel):
    count: int
    # Null without any rating.
    average: float | None
    # How many gave 1, 2, 3, 4 and 5 stars.
    by_stars: list[int]
    waiting: int
