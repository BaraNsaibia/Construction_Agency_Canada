from datetime import date, datetime, time
from decimal import Decimal
from typing import Annotated, Literal

from pydantic import BaseModel, Field

from app.core.inputs import Language

ProjectCategory = Literal["house", "townhouse", "renovation", "cottage"]


class SocialLink(BaseModel):
    name: str
    url: str


class Figure(BaseModel):
    """One number the company is proud of, such as its years in business."""

    value_en: str
    label_en: str
    value_fr: str
    label_fr: str


class CompanyFacts(BaseModel):
    name: str
    email: str
    phone: str
    address: str
    # Of the office, for the map.
    latitude: Decimal | None
    longitude: Decimal | None
    social_links: list[SocialLink]
    figures: list[Figure]
    is_demonstration: bool


class PublicService(BaseModel):
    code: str
    name_en: str
    name_fr: str
    summary_en: str
    summary_fr: str


class PublicRating(BaseModel):
    """Only with the client's consent."""

    stars: Annotated[int, Field(ge=1, le=5)]
    comment: str | None
    language: Language
    name: str
    rated_at: datetime
    is_demonstration: bool


class PublicProject(BaseModel):
    """Only what is marked as public."""

    slug: str
    title: str
    category: ProjectCategory
    location: str
    summary_en: str
    summary_fr: str
    status: Literal["IN_PROGRESS", "COMPLETED"]
    start_date: date | None
    end_date: date | None
    is_demonstration: bool
    rating: PublicRating | None


class OpenHours(BaseModel):
    weekday: int
    starts: time
    ends: time


class Site(BaseModel):
    # Nothing until it has been entered.
    company: CompanyFacts | None
    # When the office is open. Monday is 1.
    hours: list[OpenHours]
    services: list[PublicService]
    projects: list[PublicProject]
    # A demonstration without a mail service says so on its pages.
    sends_email: bool
