from fastapi import APIRouter

from app.core.db import Db
from app.core.paging import Search
from app.modules.auth.actor import StaffOnly
from app.modules.desk import service
from app.modules.desk.schemas import Desk, Hit

router = APIRouter(tags=["Desk, staff"])


@router.get("/desk")
async def desk(db: Db, actor: StaffOnly) -> Desk:
    """What waits for a decision or an answer, for what this person may see."""
    return await service.desk(db, actor)


@router.get("/search")
async def search(db: Db, actor: StaffOnly, q: Search = "") -> list[Hit]:
    """Records of every kind that match some words, a few of each. Nothing for fewer than two characters."""
    return await service.search(db, actor, q)
