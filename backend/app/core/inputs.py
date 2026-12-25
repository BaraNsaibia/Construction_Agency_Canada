"""Shapes shared by every form. The database repeats the length limits."""

from typing import Annotated

from pydantic import AfterValidator, BaseModel, ConfigDict, EmailStr, Field, StringConstraints


def one_line(value: str) -> str:
    if any(ord(c) < 32 or ord(c) == 127 for c in value):
        raise ValueError("control characters are not allowed")
    return value


def several_lines(value: str) -> str:
    value = value.replace("\r\n", "\n")
    one_line(value.replace("\n", "").replace("\t", ""))
    return value


def _text(most: int, check=one_line):  # type: ignore[no-untyped-def]
    return Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=most), AfterValidator(check)
    ]


Name = _text(120)
Company = _text(160)
Title = _text(160)
Place = _text(200)
Note = _text(1000, several_lines)
Body = _text(4000, several_lines)
Phone = Annotated[str, StringConstraints(strip_whitespace=True, pattern=r"^\+?[0-9 ().x-]{7,30}$")]
Email = Annotated[EmailStr, Field(max_length=254)]
Reference = Annotated[str, StringConstraints(pattern=r"^[A-Z]{3}-\d{4}-\d{4,}$")]


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid")
