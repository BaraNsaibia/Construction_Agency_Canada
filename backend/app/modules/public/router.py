"""Forms of the public website. Nobody is signed in here."""

from fastapi import APIRouter

from app.core.db import Db
from app.modules.auth.router import From
from app.modules.auth.schemas import Accepted
from app.modules.public import service
from app.modules.public.schemas import ContactInput
from app.modules.requests.schemas import Receipt, VisitorRequestInput
from app.modules.requests.service import create_for_visitor

router = APIRouter(prefix="/public", tags=["Website"])


@router.post("/requests", status_code=201)
async def visitor_request(data: VisitorRequestInput, db: Db, origin: From) -> Receipt:
    """A quote request from a visitor without an account."""
    return Receipt(reference=await create_for_visitor(db, data, origin.ip))


@router.post("/contact", status_code=202)
async def contact(data: ContactInput, db: Db, origin: From) -> Accepted:
    """A question from the website."""
    await service.contact(db, data, origin.ip)
    return Accepted()
