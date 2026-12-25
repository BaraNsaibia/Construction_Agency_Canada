"""Agent 4: preliminary estimates from the price list, budgets and quotations. Prices are looked up, never invented."""

from datetime import timedelta
from decimal import Decimal
from typing import Annotated, Any, Literal

from pydantic import Field
from sqlalchemy import select

from app.core.clock import today
from app.core.errors import AppError
from app.core.inputs import Input, Note, Place, Reference, Title
from app.core.paging import PageQuery
from app.modules.assistant import figures
from app.modules.assistant.toolkit import ADMIN, MANAGERS, ROWS, Context, Preview, Result, pick, tool
from app.modules.assistant.tools.projects import Commentary, OfProject, save_report
from app.modules.catalog import service as catalog
from app.modules.projects import manage
from app.modules.projects import staff as projects
from app.modules.projects.models import Project
from app.modules.projects.staff_schemas import Budget, ProjectEdit
from app.modules.quotations import service as quotations
from app.modules.quotations.models import CostItem
from app.modules.quotations.schemas import TAX_RATE, ItemCode, LineInput, QuotationInput
from app.modules.requests import staff as requests
from app.modules.requests.models import ServiceRequest
from app.modules.requests.schemas import DecisionInput, RequestStatus

CENT = Decimal("0.01")
OfRequest = Annotated[Reference, Field(description="A request reference such as REQ-2026-0001")]
OfQuotation = Annotated[Reference, Field(description="A quotation reference such as QUO-2026-0001")]


class PriceSearch(Input):
    query: Annotated[str, Field(max_length=100)] = ""
    category: Literal["MATERIAL", "LABOUR", "EQUIPMENT", "SUBCONTRACT"] | None = None


@tool(PriceSearch, MANAGERS)
async def search_prices(c: Context, x: PriceSearch) -> Result:
    """The company's price list: codes, units, prices and where each price comes from. Every estimate uses these codes,
    so look here first. What is not in the list has no price."""
    page = await catalog.list_cost_items(c.db, PageQuery(page=1, size=60), x.query, x.category, True, "name")
    rows = [
        pick(i, "name", "category", "unit", "unit_price", "source", "priced_on", item="code") for i in page.items
    ]  # fmt: skip
    return Result(rows=rows, total=page.total, link="officePrices")


class EstimateLine(Input):
    item: Annotated[ItemCode | None, Field(description="Code from search_prices. Leave it out if nothing fits")] = None
    description: Annotated[Place | None, Field(description="What it is, for a line without a code")] = None
    quantity: Annotated[Decimal, Field(gt=0, le=10_000_000, decimal_places=3)]


Lines = Annotated[list[EstimateLine], Field(min_length=1, max_length=60)]


class Estimate(Input):
    lines: Lines
    contingency_pct: Annotated[
        Decimal, Field(ge=0, le=50, description="Allowance for the unexpected, if the user wants one")
    ] = Decimal(0)


async def compute(c: Context, lines: list[EstimateLine], contingency_pct: Decimal) -> dict[str, Any]:
    """Quantity times the listed price, rounded per line. A line without a price is named and counts for nothing."""
    codes = {line.item for line in lines if line.item}
    found = await c.db.scalars(select(CostItem).where(CostItem.code.in_(codes), CostItem.is_active))
    prices = {item.code: item for item in found}
    rows, missing = [], []
    totals: dict[str, Decimal] = {}
    for line in lines:
        item = prices.get(line.item or "")
        if item is None:
            missing.append({"missing_price": line.description or line.item or "?", "quantity": line.quantity})
            continue
        amount = (line.quantity * item.unit_price).quantize(CENT)
        totals[item.category] = totals.get(item.category, Decimal(0)) + amount
        rows.append(
            {"item": item.code, "name": item.name, "category": item.category, "quantity": line.quantity,
             "unit": item.unit, "unit_price": item.unit_price, "amount": amount, "source": item.source,
             "priced_on": item.priced_on}
        )  # fmt: skip
    subtotal = sum(totals.values(), start=Decimal(0))
    allowance = (subtotal * contingency_pct / 100).quantize(CENT)
    before_tax = subtotal + allowance
    facts = {
        "subtotal": subtotal,
        **{f"{name.lower()}_amount": amount for name, amount in sorted(totals.items())},
        **({"contingency": allowance} if contingency_pct else {}),
        "before_tax": before_tax,
        "tax": quotations.amounts(before_tax, TAX_RATE)["tax"],
        "total": quotations.amounts(before_tax, TAX_RATE)["total"],
        "missing_prices": len(missing),
    }
    return {"facts": facts, "rows": rows, "missing": missing}


def _notes(missing: list[Any]) -> list[str]:
    return ["PRELIMINARY", *(["MISSING_PRICES"] if missing else [])]


@tool(Estimate, MANAGERS)
async def calculate_estimated_cost(c: Context, x: Estimate) -> Result:
    """Calculates a preliminary cost from quantities and the price list, with a total per category and the Quebec sales
    taxes. You propose the quantities and say on what you base them; the application does the arithmetic. Call it once
    per scenario to compare labour scenarios. Lines without a price are returned as missing: name them to the user and
    never guess a price."""
    done = await compute(c, x.lines, x.contingency_pct)
    rows = done["rows"] + done["missing"]
    return Result(facts=done["facts"], rows=rows, total=len(rows), link="officePrices", notes=_notes(done["missing"]))


@tool(Estimate, MANAGERS)
async def generate_material_breakdown(c: Context, x: Estimate) -> Result:
    """Only the materials of a list of quantities, with their part of the material cost and the source and date of each
    price."""
    done = await compute(c, x.lines, Decimal(0))
    rows = [r for r in done["rows"] if r["category"] == "MATERIAL"]
    whole = sum((r["amount"] for r in rows), start=Decimal(0))
    rows = [r | {"share_pct": figures.share(r["amount"], whole)} for r in sorted(rows, key=lambda r: -r["amount"])]
    return Result(
        facts={"material_amount": whole, "missing_prices": len(done["missing"])}, rows=rows + done["missing"],
        total=len(rows), link="officePrices", notes=_notes(done["missing"]),
    )  # fmt: skip


class CompareBudget(Input):
    project: OfProject | None = None
    only_over_budget: Annotated[bool, Field(description="Only projects over their budget, or on the way there")] = False


@tool(CompareBudget, MANAGERS)
async def compare_project_budget(c: Context, x: CompareBudget) -> Result:
    """Budget against the costs recorded so far, for the projects this person runs, and the final cost if spending goes
    on at the same pace as the progress. Use it for projects that exceed their budget."""
    if x.project:
        # A project this person may see but does not run has no money to show them.
        await projects.costs(c.db, c.actor, x.project)
    rows = await figures.budgets(c.db, c.actor, x.project)
    if x.only_over_budget:
        rows = [r for r in rows if r["budget_state"] in ("OVER", "AT_RISK")]
    link = f"officeProject/{x.project}?tab=costs" if x.project else "officeProjects"
    projected = any("cost_at_this_pace" in r for r in rows)
    return Result(rows=rows[:ROWS], total=len(rows), link=link, notes=["PROJECTION"] if projected else [])


class EstimationReport(Estimate):
    title: Title
    commentary: Commentary
    request: OfRequest | None = None
    project: OfProject | None = None


@tool(EstimationReport, MANAGERS, "ROUTINE")
async def generate_estimation_report(c: Context, x: EstimationReport) -> Result:
    """Saves an internal, preliminary estimate as a report, for a request or a project if there is one. The application
    calculates it again from the price list. It is not a quotation, and the client never sees it."""
    request_id = project_id = None
    if x.request:
        await requests.get(c.db, c.actor, x.request)
        request_id = await c.db.scalar(select(ServiceRequest.id).where(ServiceRequest.reference == x.request))
    if x.project:
        await projects.costs(c.db, c.actor, x.project)
        project_id = await c.db.scalar(select(Project.id).where(Project.reference == x.project))
    done = await compute(c, x.lines, x.contingency_pct)
    sections = [{"name": name, "rows": done[key]} for name, key in (("estimate", "rows"), ("missing", "missing"))]
    content = {"facts": done["facts"], "sections": [s for s in sections if s["rows"]]}
    return await save_report(
        c, "estimation", x.title, x.commentary, content, ["INTERNAL", *_notes(done["missing"])],
        project_id=project_id, request_id=request_id,
    )  # fmt: skip


def _service(c: Context, row: Any) -> str:
    return row.name_fr if c.language == "fr" else row.name_en


class FindRequests(Input):
    query: Annotated[str, Field(max_length=100)] = ""
    status: list[RequestStatus] = []
    without_manager: bool = False


@tool(FindRequests, MANAGERS)
async def find_requests(c: Context, x: FindRequests) -> Result:
    """Requests from clients, by status or words. Those waiting for an answer are NEW, UNDER_REVIEW and
    INFO_REQUESTED."""
    page = await requests.list_all(
        c.db, c.actor, PageQuery(page=1, size=ROWS), x.query, list(x.status), None, x.without_manager, "-created_at"
    )
    rows = [
        pick(r, "location", "estimated_budget", request="reference", request_status="status", client="contact_name",
             manager="manager_name", received="created_at") | {"service": _service(c, r.service)}
        for r in page.items
    ]  # fmt: skip
    filters = [f"q={x.query}"] if x.query else []
    filters += [f"status={','.join(x.status)}"] if x.status else []
    return Result(rows=rows, total=page.total, link="officeRequests" + ("?" + "&".join(filters) if filters else ""))


class OneRequest(Input):
    request: OfRequest


@tool(OneRequest, MANAGERS)
async def get_service_request(c: Context, x: OneRequest) -> Result:
    """One request in full: what the client wants, where, their budget and dates, and the quotations made for it. The
    description is the client's own text."""
    r = await requests.get(c.db, c.actor, x.request)
    facts = pick(
        r, "location", "construction_type", "description", "additional_requirements", "estimated_budget",
        "desired_start", request="reference", request_status="status", client="contact_name", manager="manager_name",
    )  # fmt: skip
    rows = [
        pick(q, "total", "valid_until", quotation="reference", quotation_status="status", preliminary="is_preliminary")
        for q in r.quotations
    ]
    return Result(facts=facts | {"service": _service(c, r.service)}, rows=rows, link=f"officeRequest/{x.request}")


class DraftQuotation(Input):
    request: OfRequest
    lines: Lines
    notes: Annotated[Note | None, Field(description="Shown to the client if the quotation is sent")] = None
    valid_days: Annotated[int, Field(ge=1, le=180)] = 30


@tool(DraftQuotation, MANAGERS, "ROUTINE")
async def draft_quotation(c: Context, x: DraftQuotation) -> Result:
    """Prepares a preliminary quotation for a request, as a draft that only the team sees. Every line needs a code from
    the price list. A person checks it, and sending it needs an administrator."""
    done = await compute(c, x.lines, Decimal(0))
    if done["missing"]:
        names = ", ".join(m["missing_price"] for m in done["missing"])
        raise AppError(422, "MISSING_PRICES", f"There is no price for: {names}.", {"lines": "missing_price"})
    data = QuotationInput(
        is_preliminary=True, notes=x.notes, valid_until=await today(c.db) + timedelta(days=x.valid_days),
        lines=[
            LineInput(description=r["name"], quantity=r["quantity"], unit=r["unit"], unit_price=r["unit_price"],
                      cost_item=r["item"])
            for r in done["rows"]
        ],
    )  # fmt: skip
    reference = await quotations.create(c.db, c.actor, x.request, data)
    q = await quotations.get(c.db, c.actor, reference)
    facts = pick(q, "subtotal", "tax", "total", "valid_until", quotation="reference", request="request_reference")
    return Result(facts=facts, link=f"officeQuotation/{reference}", notes=["PRELIMINARY"])


class SendQuotation(Input):
    quotation: OfQuotation
    reason: Place


async def _sending(c: Context, x: SendQuotation) -> Preview:
    q = await quotations.get(c.db, c.actor, x.quotation)
    if not q.can_edit:
        raise AppError(409, "QUOTATION_ISSUED", "This quotation was already sent, or its request is decided.")
    if not q.has_account:
        raise AppError(409, "NO_CLIENT_ACCOUNT", "This client has no account yet, so they could not read this.")
    if not q.lines or q.valid_until is None or q.valid_until < await today(c.db):
        raise AppError(422, "VALIDATION_FAILED", "It needs at least one line and a valid date.", {"lines": "missing"})
    return Preview(
        title=f"{q.contact_name}, {q.location}", reference=q.reference, link=f"officeQuotation/{q.reference}",
        reason=x.reason, version=q.version,
        changes=[
            {"field": "quotation_status", "before": q.status, "after": "ISSUED"},
            {"field": "preliminary", "before": None, "after": q.is_preliminary},
            {"field": "total", "before": None, "after": q.total},
            {"field": "valid_until", "before": None, "after": q.valid_until},
        ],
    )  # fmt: skip


@tool(SendQuotation, MANAGERS, "APPROVAL", _sending)
async def issue_quotation(c: Context, x: SendQuotation) -> Result:
    """Asks an administrator to send a drafted quotation to the client. Once sent, it can no longer change."""
    await quotations.issue(c.db, c.actor, x.quotation, c.version or 0)
    q = await quotations.get(c.db, c.actor, x.quotation)
    facts = pick(q, "total", "valid_until", "issued_at", quotation="reference", quotation_status="status")
    return Result(facts=facts, link=f"officeQuotation/{x.quotation}")


class NewBudget(Input):
    project: OfProject
    budget: Budget
    reason: Place


async def _budgeting(c: Context, x: NewBudget) -> Preview:
    await projects.costs(c.db, c.actor, x.project)
    p = await projects.get(c.db, c.actor, x.project)
    if p.is_archived:
        raise AppError(409, "PROJECT_ARCHIVED", "This project is archived. Restore it before changing it.")
    if p.budget == x.budget:
        raise AppError(422, "VALIDATION_FAILED", "This is already the budget.", {"budget": "unchanged"})
    return Preview(
        title=p.title, reference=p.reference, link=f"officeProject/{p.reference}", reason=x.reason, version=p.version,
        changes=[{"field": "budget", "before": p.budget, "after": x.budget}],
    )  # fmt: skip


@tool(NewBudget, MANAGERS, "APPROVAL", _budgeting)
async def update_project_budget(c: Context, x: NewBudget) -> Result:
    """Asks an administrator to change the budget of a project."""
    p = await projects.get(c.db, c.actor, x.project)
    data = ProjectEdit(
        title=p.title, category=p.category, location=p.location, description=p.description or None, service=p.service,  # type: ignore[arg-type]
        start_date=p.start_date, deadline=p.deadline, budget=x.budget, client_id=p.client.id if p.client else None,
        version=c.version or 0,
    )  # fmt: skip
    await manage.edit(c.db, c.actor, x.project, data)
    return Result(facts={"project": x.project, "budget": x.budget}, link=f"officeProject/{x.project}")


class RejectRequest(Input):
    request: OfRequest
    message: Annotated[Note, Field(description="What the client reads, in their language: a polite, honest reason")]


async def _rejecting(c: Context, x: RejectRequest) -> Preview:
    r = await requests.get(c.db, c.actor, x.request)
    if "reject" not in r.actions:
        raise AppError(409, "STATUS_REFUSED", "The request cannot take this step from its current status.")
    return Preview(
        title=f"{r.contact_name}, {r.location}", reference=r.reference, link=f"officeRequest/{r.reference}",
        version=r.version,
        changes=[
            {"field": "request_status", "before": r.status, "after": "REJECTED"},
            {"field": "message", "before": None, "after": x.message},
        ],
    )  # fmt: skip


@tool(RejectRequest, ADMIN, "APPROVAL", _rejecting)
async def reject_request(c: Context, x: RejectRequest) -> Result:
    """Asks an administrator to turn a client's request down. When they approve, the client gets the message."""
    await requests.decide(
        c.db, c.actor, x.request, "REJECTED", DecisionInput(message=x.message, version=c.version or 0)
    )
    return Result(facts={"request": x.request, "request_status": "REJECTED"}, link=f"officeRequest/{x.request}")
