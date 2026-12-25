"""Edits made at the same time by different people."""

from typing import Protocol

from app.core.errors import AppError


class Versioned(Protocol):
    version: int


def expect(row: Versioned, version: int) -> None:
    """The caller holds the row's lock. A person who edited an older copy looks at the new one first."""
    if row.version != version:
        raise AppError(409, "CHANGED_MEANWHILE", "Someone else changed this record while you were editing it.")
