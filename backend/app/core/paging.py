"""The list contract shared by every table: page, page_size and total."""

from typing import Annotated, Generic, TypeVar

from fastapi import Depends, Query
from pydantic import BaseModel

T = TypeVar("T")


class Page(BaseModel, Generic[T]):
    items: list[T]
    page: int
    page_size: int
    total: int


class PageQuery(BaseModel):
    page: int
    size: int


def page_query(
    page: Annotated[int, Query(ge=1, le=100_000)] = 1, page_size: Annotated[int, Query(ge=1, le=100)] = 25
) -> PageQuery:
    return PageQuery(page=page, size=page_size)


Paging = Annotated[PageQuery, Depends(page_query)]


Search = Annotated[str, Query(max_length=100, description="Words to look for")]


def like(term: str) -> str:
    """A search term as a literal pattern: % and _ typed by a person mean themselves."""
    escaped = term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return f"%{escaped}%"
