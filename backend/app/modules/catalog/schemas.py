from datetime import date, datetime, time
from decimal import Decimal
from typing import Annotated, Literal, Self

from pydantic import AnyHttpUrl, BaseModel, Field, StringConstraints, model_validator

from app.core.inputs import Email, Input, Name, Phone, Place, Title
from app.modules.projects.staff_schemas import ProjectCategory
from app.modules.quotations.schemas import ItemCode, Unit
from app.modules.ratings.schemas import PublicRating

Summary = Annotated[str, StringConstraints(strip_whitespace=True, max_length=300)]
Slug = Annotated[str, StringConstraints(pattern=r"^[a-z0-9]+(-[a-z0-9]+)*$", max_length=60)]
CostItemCategory = Literal["MATERIAL", "LABOUR", "EQUIPMENT", "SUBCONTRACT"]


class ServiceInput(Input):
    name_en: Name
    name_fr: Name
    summary_en: Summary = ""
    summary_fr: Summary = ""
    position: Annotated[int, Field(ge=0, le=999)] = 0
    is_active: bool = True


class NewService(ServiceInput):
    code: Annotated[str, StringConstraints(pattern=r"^[a-z][a-z-]{0,39}$")]


class ServiceRow(BaseModel):
    code: str
    name_en: str
    name_fr: str
    summary_en: str
    summary_fr: str
    position: int
    is_active: bool


class SocialLink(Input):
    name: Name
    url: AnyHttpUrl


class Figure(Input):
    """Something the company can say about itself in a number, in both languages."""

    value_en: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=16)]
    label_en: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=60)]
    value_fr: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=16)]
    label_fr: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=60)]


class CompanyInput(Input):
    name: Name
    email: Email
    phone: Phone
    address: Place
    latitude: Annotated[Decimal, Field(ge=-90, le=90, max_digits=8, decimal_places=5)] | None = None
    longitude: Annotated[Decimal, Field(ge=-180, le=180, max_digits=8, decimal_places=5)] | None = None
    social_links: Annotated[list[SocialLink], Field(max_length=8)] = []
    figures: Annotated[list[Figure], Field(max_length=4)] = []

    @model_validator(mode="after")
    def place_is_whole(self) -> Self:
        if (self.latitude is None) != (self.longitude is None):
            raise ValueError("give both the latitude and the longitude, or neither")
        return self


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


class Company(CompanyFacts):
    currency: str
    time_zone: str


class CostItemInput(Input):
    name: Title
    category: CostItemCategory
    unit: Unit
    unit_price: Annotated[Decimal, Field(ge=0, max_digits=12, decimal_places=2)]
    # Where the price comes from. An estimate repeats it, so nobody mistakes it for an offer.
    source: Place
    priced_on: date
    is_active: bool = True


class NewCostItem(CostItemInput):
    code: ItemCode


class CostItemRow(BaseModel):
    code: str
    name: str
    category: CostItemCategory
    unit: str
    unit_price: Decimal
    source: str
    priced_on: date
    is_active: bool
    is_demonstration: bool


class Enquiry(BaseModel):
    id: int
    name: str
    email: str
    phone: str | None
    message: str
    created_at: datetime
    handled_at: datetime | None
    handled_by: str | None


class HandledInput(Input):
    handled: bool


class PublicService(BaseModel):
    code: str
    name_en: str
    name_fr: str
    summary_en: str
    summary_fr: str


class PublicProject(BaseModel):
    """Only what an administrator chose to publish."""

    slug: str
    title: str
    category: ProjectCategory
    location: str
    summary_en: str
    summary_fr: str
    status: Literal["IN_PROGRESS", "COMPLETED"]
    start_date: date | None
    end_date: date | None
    has_image: bool
    is_demonstration: bool
    # By the client, who agreed to show it here.
    rating: PublicRating | None


class OpenHours(BaseModel):
    weekday: int
    starts: time
    ends: time


class Site(BaseModel):
    # Nothing until an administrator has entered it.
    company: CompanyFacts | None
    # When the office is open, which is also when people can book. Monday is 1.
    hours: list[OpenHours]
    services: list[PublicService]
    projects: list[PublicProject]
    # A demonstration without a mail service says so on its pages.
    sends_email: bool


class PublishingInput(Input):
    is_public: bool
    slug: Slug | None = None
    summary_en: Summary = ""
    summary_fr: Summary = ""
    cover_document_id: int | None = None
    version: int


class Publishing(BaseModel):
    is_public: bool
    slug: str | None
    summary_en: str
    summary_fr: str
    cover_document_id: int | None
    version: int
