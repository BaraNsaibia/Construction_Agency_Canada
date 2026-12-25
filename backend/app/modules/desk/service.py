"""The working day of the team: what waits, and one search over everything.

Both ask the lists themselves, so nobody sees or counts a record here that their own lists would not show."""

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.paging import Page, PageQuery
from app.modules.assistant import service as assistant
from app.modules.auth.actor import Actor
from app.modules.catalog import service as catalog
from app.modules.clients import service as clients
from app.modules.complaints import staff as complaints
from app.modules.desk.schemas import Desk, Hit
from app.modules.employees import service as employees
from app.modules.projects import staff as projects
from app.modules.quotations import service as quotations
from app.modules.ratings import service as ratings
from app.modules.requests import staff as requests
from app.modules.reservations import staff as reservations
from app.modules.tasks import reading as tasks
from app.modules.tasks.schemas import TaskRow

FIRST = PageQuery(page=1, size=6)
COUNT = PageQuery(page=1, size=1)
HITS = PageQuery(page=1, size=4)
OPEN = ["NEW", "UNDER_REVIEW", "INFO_REQUESTED"]


async def _tasks(
    db: AsyncSession, actor: Actor, paging: PageQuery, q: str = "", status: tuple[str, ...] = (), late: bool = False
) -> Page[TaskRow]:
    who, period = (None, None, False, False), (None, None)
    return await tasks.list_all(db, actor, paging, q, *who, list(status), None, late, *period, "deadline")


async def desk(db: AsyncSession, actor: Actor) -> Desk:
    """What has waited longest comes first, except appointments, where the next one does."""
    admin, manager = actor.role == "ADMIN", actor.role != "EMPLOYEE"
    return Desk(
        requests=await requests.list_all(db, actor, FIRST, "", ["NEW"], None, False, "created_at") if manager else None,
        reservations=await reservations.list_all(db, actor, FIRST, "", [], None, None, None, True, "start"),
        complaints=await complaints.list_all(db, actor, FIRST, "", ["NEW"], None, None, False, "created_at"),
        reviews=await _tasks(db, actor, FIRST, status=("UNDER_REVIEW",)) if manager else None,
        ratings=await ratings.list_all(db, actor, FIRST, "", None, "waiting", "rated_at") if admin else None,
        enquiries=await catalog.list_enquiries(db, FIRST, "", False) if admin else None,
        unassigned=(await requests.list_all(db, actor, COUNT, "", OPEN, None, True, "created_at")).total
        if admin
        else None,
        approvals=(await assistant.list_actions(db, actor, COUNT, True, [], [])).total if admin else None,
        late_tasks=(await _tasks(db, actor, COUNT, late=True)).total,
    )


def _said(*parts: str | None) -> str:
    return ", ".join(p for p in parts if p)


async def search(db: AsyncSession, actor: Actor, q: str) -> list[Hit]:
    """The best few of every kind that this person may open."""
    q, hits = q.strip(), list[Hit]()
    if len(q) < 2:
        return hits
    for p in (await projects.list_all(db, actor, HITS, q, [], None, False, False, "-created_at")).items:
        hits.append(Hit(kind="project", key=p.reference, title=p.title, detail=_said(p.reference, p.location)))
    if actor.role != "EMPLOYEE":
        for c in (await clients.list_all(db, actor, HITS, q, None, None, "name")).items:
            hits.append(Hit(kind="client", key=str(c.id), title=c.name, detail=_said(c.company_name, c.email)))
        for r in (await requests.list_all(db, actor, HITS, q, [], None, False, "-created_at")).items:
            hits.append(
                Hit(kind="request", key=r.reference, title=r.contact_name, detail=_said(r.reference, r.location))
            )
        for x in (await quotations.list_for_staff(db, actor, HITS, q, None, "-created_at")).items:
            hits.append(
                Hit(kind="quotation", key=x.reference, title=x.contact_name, detail=_said(x.reference, x.location))
            )
    for t in (await _tasks(db, actor, HITS, q)).items:
        hits.append(Hit(kind="task", key=str(t.id), title=t.name, detail=_said(t.project_title, t.assignee_name)))
    for m in (await complaints.list_all(db, actor, HITS, q, [], None, None, False, "-created_at")).items:
        hits.append(Hit(kind="complaint", key=m.reference, title=m.subject, detail=_said(m.reference, m.client_name)))
    if actor.role != "EMPLOYEE":
        for e in (await employees.list_all(db, HITS, q, [], None, "", "name")).items:
            hits.append(Hit(kind="employee", key=str(e.id), title=e.name, detail=e.job_title))
    return hits
