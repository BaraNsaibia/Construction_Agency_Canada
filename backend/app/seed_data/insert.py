from typing import Any

from sqlalchemy import column, table
from sqlalchemy.dialects.postgresql import JSONB, TSTZRANGE, Range
from sqlalchemy.ext.asyncio import AsyncSession


async def insert(db: AsyncSession, into: str, /, **values: Any) -> int:
    kinds = {dict: JSONB, Range: TSTZRANGE}
    columns = (column(key, kinds.get(type(value))) for key, value in values.items())
    row = table(into, column("id"), *columns)
    return (await db.execute(row.insert().values(**values).returning(row.c.id))).scalar_one()
