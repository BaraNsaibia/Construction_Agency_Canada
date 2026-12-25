from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, StringConstraints

from app.core.inputs import Email, Input, Name, Phone
from app.modules.auth.actor import RoleCode
from app.modules.auth.schemas import Language

StaffRole = Literal["ADMIN", "PROJECT_MANAGER", "EMPLOYEE"]


class UserFilter(BaseModel):
    q: Annotated[str, StringConstraints(strip_whitespace=True, max_length=100)] = ""
    role: RoleCode | None = None
    is_active: bool | None = None


class StaffInput(Input):
    full_name: Name
    email: Email
    role: StaffRole
    job_title: Name
    phone: Phone | None = None
    language: Language = "en"


class RoleInput(Input):
    role: StaffRole


class UserOut(BaseModel):
    id: int
    full_name: str
    email: str
    role: RoleCode
    is_active: bool
    is_open: bool
    is_demonstration: bool
    created_at: datetime
