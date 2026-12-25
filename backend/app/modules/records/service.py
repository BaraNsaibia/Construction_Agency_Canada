"""Reads any table of the registry: pages, search, one filter, sorting, single records and exports."""

import csv
import io
import json
from collections.abc import AsyncIterator
from datetime import UTC, date, datetime
from decimal import Decimal
from typing import Any

from pydantic import BaseModel
from sqlalchemy import Select, or_
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.db import fetch_page, get_sessionmaker
from app.core.errors import not_found
from app.core.paging import PageQuery, like, ordered
from app.modules.audit.service import record
from app.modules.auth.actor import Actor
from app.modules.records.registry import TABLES, Kind, Table

Value = str | int | float | bool | dict[str, Any] | list[Any] | None


class ColumnOut(BaseModel):
    name: str
    kind: Kind


class RecordPage(BaseModel):
    columns: list[ColumnOut]
    options: list[str]
    items: list[dict[str, Value]]
    page: int
    page_size: int
    total: int


class Record(BaseModel):
    id: int
    columns: list[ColumnOut]
    values: dict[str, Value]


def _plain(value: Any) -> Any:
    if isinstance(value, Decimal):
        return str(value)
    if isinstance(value, datetime):
        return value.astimezone(UTC).isoformat()
    return value.isoformat() if isinstance(value, date) else value


def _find(name: str) -> Table:
    table = TABLES.get(name)
    if table is None:
        raise not_found()
    return table


def _query(table: Table, q: str, only: str | None, sort: str, everything: bool) -> tuple[Select[Any], list[ColumnOut]]:
    shown = [c for c in table.columns if everything or c.listed]
    query = table.source.with_only_columns(table.key.label("id"), *(c.value.label(c.name) for c in shown))
    if q:
        query = query.where(or_(*(column.ilike(like(q)) for column in table.search)))
    if only:
        query = query.where(table.filter == only)
    columns = {c.name: c.value for c in table.columns if c.kind != "json"} | {"id": table.key}
    return ordered(query, sort, columns, table.key), [ColumnOut(name=c.name, kind=c.kind) for c in shown]


async def list_records(
    db: AsyncSession, name: str, paging: PageQuery, q: str, only: str | None, sort: str
) -> RecordPage:
    table = _find(name)
    query, columns = _query(table, q, only, sort, everything=False)
    rows, total = await fetch_page(db, query, paging.page, paging.size)
    names = ["id", *(c.name for c in columns)]
    return RecordPage(
        columns=columns,
        options=list(table.options),
        items=[{key: _plain(value) for key, value in zip(names, row, strict=True)} for row in rows],
        page=paging.page,
        page_size=paging.size,
        total=total,
    )


async def get_record(db: AsyncSession, name: str, key: int) -> Record:
    table = _find(name)
    query, columns = _query(table, "", None, "id", everything=True)
    row = (await db.execute(query.where(table.key == key))).one_or_none()
    if row is None:
        raise not_found()
    values = {c.name: _plain(value) for c, value in zip(columns, row[1:], strict=True)}
    return Record(id=key, columns=columns, values=values)


def cell(value: Any) -> str:
    """Spreadsheets run text that begins like a formula. A quote in front keeps it text."""
    if value is None:
        return ""
    if isinstance(value, bool):
        return "yes" if value else "no"
    if isinstance(value, dict | list):
        return json.dumps(value, ensure_ascii=False)
    text = str(_plain(value))
    risky = isinstance(value, str) and text.lstrip()[:1] in ("=", "+", "-", "@", "\t", "\r")
    return f"'{text}" if risky else text


async def export(db: AsyncSession, actor: Actor, name: str, q: str, only: str | None, sort: str) -> AsyncIterator[str]:
    """Every row that matches, a part at a time, as CSV. Who exported what is kept in the activity log."""
    query, columns = _query(_find(name), q, only, sort, everything=True)
    record(db, "records.exported", actor.user_id, table=name, search=q, filter=only)
    await db.commit()

    async def lines() -> AsyncIterator[str]:
        buffer = io.StringIO()
        writer = csv.writer(buffer)
        # The mark in front tells spreadsheets that accents are UTF-8.
        buffer.write("\ufeff")
        writer.writerow(["id", *(c.name for c in columns)])
        # The request's own session is closed by the time this runs.
        async with get_sessionmaker()() as reading:
            rows = await reading.stream(query.execution_options(yield_per=500))
            async for part in rows.partitions(500):
                writer.writerows([cell(value) for value in row] for row in part)
                yield buffer.getvalue()
                buffer.seek(0)
                buffer.truncate()
        yield buffer.getvalue()

    return lines()
