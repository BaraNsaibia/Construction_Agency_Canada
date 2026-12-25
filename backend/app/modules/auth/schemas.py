from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, Field, StringConstraints

from app.core.inputs import Company, Email, Input, Name, Phone
from app.modules.auth.actor import RoleCode

Language = Literal["en", "fr"]


# The upper bound only stops abuse. The password rules live in core/security.py.
Password = Annotated[str, Field(min_length=1, max_length=1000)]
Token = Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9_-]{43}$")]


class RegisterInput(Input):
    full_name: Name
    email: Email
    password: Password
    phone: Phone | None = None
    language: Language = "en"


class LoginInput(Input):
    email: Email
    password: Password


class EmailInput(Input):
    email: Email


class LinkPasswordInput(Input):
    token: Token
    password: Password


class ChangePasswordInput(Input):
    current_password: Password
    new_password: Password


class ProfileInput(Input):
    full_name: Name | None = None
    phone: Phone | None = None
    company_name: Company | None = None
    language: Language | None = None


class Me(BaseModel):
    full_name: str
    email: str
    role: RoleCode
    language: Language
    phone: str | None
    company_name: str | None
    is_demonstration: bool


class SessionOut(BaseModel):
    id: int
    is_current: bool
    device: str
    created_at: datetime
    last_seen_at: datetime


class Accepted(BaseModel):
    status: Literal["ACCEPTED"] = "ACCEPTED"
