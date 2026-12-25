from typing import Annotated, Literal

from pydantic import BaseModel, Field, StringConstraints

from app.core.inputs import Email, Input, Language

# The upper bound only stops abuse. The password rules live in core/security.py.
Password = Annotated[str, Field(min_length=1, max_length=1000)]
Token = Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9_-]{43}$")]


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


class Me(BaseModel):
    full_name: str
    email: str
    language: Language
    is_demonstration: bool


class Accepted(BaseModel):
    status: Literal["ACCEPTED"] = "ACCEPTED"
