"""Database engine and session. Services commit; reading code never does."""

from collections.abc import AsyncIterator
from functools import lru_cache
from typing import Annotated, Any

from fastapi import Depends
from sqlalchemy import BigInteger, DateTime, Row, Select, Text, func, select
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase

from app.core.config import get_settings

# The job tables live in their own schema. No statement may run away with the database.
CONNECTION_OPTIONS = "-c search_path=public,jobs -c statement_timeout=15000 -c lock_timeout=5000"


class Base(DeclarativeBase):
    type_annotation_map = {int: BigInteger, str: Text}


Timestamp = DateTime(timezone=True)


@lru_cache
def get_engine() -> AsyncEngine:
    return create_async_engine(
        get_settings().database_url,
        pool_pre_ping=True,
        pool_size=10,
        connect_args={"options": CONNECTION_OPTIONS},
    )


@lru_cache
def get_sessionmaker() -> async_sessionmaker[AsyncSession]:
    return async_sessionmaker(get_engine(), expire_on_commit=False)


async def open_session() -> AsyncIterator[AsyncSession]:
    async with get_sessionmaker()() as session:
        yield session


Db = Annotated[AsyncSession, Depends(open_session)]


async def fetch_page(db: AsyncSession, query: Select[Any], page: int, size: int) -> tuple[list[Row[Any]], int]:
    """Rows of one page and the total number of rows."""
    total = await db.scalar(select(func.count()).select_from(query.order_by(None).subquery()))
    rows = (await db.execute(query.limit(size).offset((page - 1) * size))).all()
    return list(rows), total or 0
