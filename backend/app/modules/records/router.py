from typing import Annotated

from fastapi import APIRouter, Query
from fastapi.responses import StreamingResponse

from app.core.db import Db
from app.core.paging import Paging, Search, Sort
from app.modules.auth.actor import AdminOnly
from app.modules.records import service
from app.modules.records.service import Record, RecordPage

router = APIRouter(prefix="/records", tags=["Records explorer, administrators only"])
Only = Annotated[str | None, Query(max_length=40, description="One of the options of this table")]


@router.get("/{table}")
async def records(
    table: str, db: Db, _: AdminOnly, paging: Paging, q: Search = "", only: Only = None, sort: Sort = "-id"
) -> RecordPage:
    """Rows of one table, without anything secret."""
    return await service.list_records(db, table, paging, q, only, sort)


@router.get("/{table}/export", response_class=StreamingResponse)
async def export(
    table: str, db: Db, actor: AdminOnly, q: Search = "", only: Only = None, sort: Sort = "-id"
) -> StreamingResponse:
    """Every matching row as CSV. The export is written in the activity log."""
    lines = await service.export(db, actor, table, q, only, sort)
    disposition = {"Content-Disposition": f'attachment; filename="corbel-{table}.csv"', "Cache-Control": "no-store"}
    return StreamingResponse(lines, media_type="text/csv; charset=utf-8", headers=disposition)


@router.get("/{table}/{key}")
async def one(table: str, key: int, db: Db, _: AdminOnly) -> Record:
    """One row with every column that may be shown."""
    return await service.get_record(db, table, key)
