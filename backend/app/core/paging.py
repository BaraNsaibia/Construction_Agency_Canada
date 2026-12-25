"""The list contract shared by every table: page, page_size and total."""

from typing import Annotated, Any, Generic, TypeVar

from fastapi import Depends, Query
from pydantic import BaseModel
from sqlalchemy import Select

from app.core.errors import AppError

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
Sort = Annotated[str, Query(pattern=r"^-?[a-z_]{1,40}$", description="A column. A minus sign in front reverses it")]


def ordered(query: Select[Any], sort: str, columns: dict[str, Any], key: Any) -> Select[Any]:
    """Orders by one of the named columns. The key makes the order the same on every page."""
    column = columns.get(sort.removeprefix("-"))
    if column is None:
        raise AppError(422, "VALIDATION_FAILED", "This list cannot be sorted like that.", {"sort": "unknown"})
    down = sort.startswith("-")
    return query.order_by((column.desc() if down else column).nulls_last(), key.desc() if down else key)


def like(term: str) -> str:
    """A search term as a literal pattern: % and _ typed by a person mean themselves."""
    escaped = term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return f"%{escaped}%"
