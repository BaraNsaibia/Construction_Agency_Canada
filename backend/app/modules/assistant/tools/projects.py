"""Agent 1: progress, delays, priorities and reports of the projects a person may see."""

from datetime import date, timedelta
from decimal import Decimal
from typing import Annotated, Any

from pydantic import Field
from sqlalchemy import func, select
from sqlalchemy.orm import aliased

from app.core.clock import today
from app.core.errors import AppError, not_found
from app.core.inputs import Input, Place, Reference, Title
from app.core.paging import PageQuery
from app.modules.assistant import figures
from app.modules.assistant.models import AiReport
from app.modules.assistant.toolkit import ADMIN, MANAGERS, ROWS, Context, Preview, Result, pick, plain, tool
from app.modules.employees.workload import loads, monday, rounded, spread
from app.modules.projects import manage
from app.modules.projects import staff as projects
from app.modules.projects.models import Project, ProjectMember, Task, TaskDependency
from app.modules.projects.policy import managed_by, may_see_costs
from app.modules.projects.schemas import ProjectStatus, TaskStatus
from app.modules.tasks import reading as tasks
from app.modules.tasks import service as change
from app.modules.tasks.schemas import TaskEdit, TaskRow
from app.modules.users.models import Employee, User

OfProject = Annotated[Reference, Field(description="A project reference such as PRJ-2026-0001")]
Commentary = Annotated[
    str,
    Field(
        min_length=1,
        max_length=6000,
        description="Your commentary: what stands out and what to do next. The figures are added by the application, "
        "so mention only the few that matter, exactly as a tool returned them. Plain paragraphs and lists.",
    ),
]


class FindProjects(Input):
    query: Annotated[str, Field(max_length=100, description="Part of a name, place, client or reference")] = ""
    status: list[ProjectStatus] = []
    with_late_tasks: bool = False


@tool(FindProjects, MANAGERS)
async def find_projects(c: Context, x: FindProjects) -> Result:
    """Finds projects by name, place, client or status, and gives their references. Use it first when somebody names a
    project without its reference. For which projects are delayed, use analyze_project_performance."""
    page = await projects.list_all(
        c.db, c.actor, PageQuery(page=1, size=ROWS), x.query, list(x.status), None, False, x.with_late_tasks, "title"
    )
    rows = [
        pick(p, "progress_pct", "deadline", "overdue_tasks", "location", project="reference", project_title="title",
             project_status="status", manager="manager_name", client="client_name")
        for p in page.items
    ]  # fmt: skip
    filters = [f"q={x.query}"] if x.query else []
    filters += [f"status={','.join(x.status)}"] if x.status else []
    filters += ["late=true"] if x.with_late_tasks else []
    return Result(rows=rows, total=page.total, link="officeProjects" + ("?" + "&".join(filters) if filters else ""))


class OneProject(Input):
    project: OfProject


@tool(OneProject, MANAGERS)
async def get_project_details(c: Context, x: OneProject) -> Result:
    """Everything about one project: dates, status, progress, team, milestones, levels, budget and recent news."""
    p = await projects.get(c.db, c.actor, x.project)
    facts = pick(
        p, "category", "location", "progress_pct", "start_date", "deadline", "completed_on", "open_tasks",
        "overdue_tasks", "description", project="reference", project_title="title", project_status="status",
        manager="manager_name", client="client_name",
    )  # fmt: skip
    if p.progress_override_pct is not None:
        facts["progress_set_by_hand"] = p.progress_override_reason
    if may_see_costs(c.actor, p.membership):
        money = await figures.budgets(c.db, c.actor, x.project)
        facts |= {name: value for name, value in money[0].items() if name in ("budget", "spent", "remaining")}
    facts["team"] = [f"{m.name}, {m.job_title}" for m in p.members]
    facts["news"] = [f"{u.created_at.date()}: {u.title}" for u in p.updates[:5]]
    facts["levels"] = [f"{v.level}: {v.completion_pct} %" for v in p.levels]
    rows = [pick(m, "reached_on", milestone="title", deadline="due_on") for m in p.milestones]
    return Result(facts={k: v for k, v in facts.items() if v != []}, rows=rows, link=f"officeProject/{x.project}")


class FindTasks(Input):
    project: OfProject | None = None
    status: list[TaskStatus] = []
    employee_id: int | None = None
    nobody_assigned: bool = False
    due_from: Annotated[date | None, Field(description="First deadline to include")] = None
    due_to: Annotated[date | None, Field(description="Last deadline to include")] = None


async def _tasks(c: Context, conditions: list[Any], link: str) -> Result:
    day = await today(c.db)
    where = Project.archived_at.is_(None)
    for condition in conditions:
        where &= condition
    rows = await tasks.rows_of(c.db, c.actor, where)
    rows.sort(key=lambda t: (t.deadline or date.max, t.id))
    return Result(rows=[figures.task(t, day) for t in rows[:ROWS]], total=len(rows), link=link)


@tool(FindTasks, MANAGERS)
async def get_project_tasks(c: Context, x: FindTasks) -> Result:
    """Tasks of one project or of all projects, by status, person or deadline. For what must be done this week, give the
    days of the week as due_from and due_to."""
    where, link = [], "officeTasks?view=table"
    if x.project:
        await projects.get(c.db, c.actor, x.project)
        where.append(Project.reference == x.project)
        link += f"&project={x.project}"
    if x.status:
        where.append(Task.status.in_(x.status))
        link += f"&status={','.join(x.status)}"
    elif x.due_from or x.due_to:
        where.append(Task.status != "COMPLETED")
    if x.nobody_assigned:
        where.append(Task.assignee_id.is_(None))
        link += "&unassigned=true"
    elif x.employee_id:
        where.append(Task.assignee_id == x.employee_id)
        link += f"&assignee={x.employee_id}"
    if x.due_from:
        where.append(Task.deadline >= x.due_from)
        link += f"&from={x.due_from}"
    if x.due_to:
        where.append(Task.deadline <= x.due_to)
        link += f"&to={x.due_to}"
    return await _tasks(c, where, link)


class MaybeProject(Input):
    project: OfProject | None = None


@tool(MaybeProject, MANAGERS)
async def get_overdue_tasks(c: Context, x: MaybeProject) -> Result:
    """Unfinished tasks whose deadline has passed, in one project or in all of them."""
    where, link = [tasks.late(await today(c.db))], "officeTasks?view=table&late=true"
    if x.project:
        await projects.get(c.db, c.actor, x.project)
        where.append(Project.reference == x.project)
        link += f"&project={x.project}"
    return await _tasks(c, where, link)


@tool(OneProject, MANAGERS)
async def analyze_project_progress(c: Context, x: OneProject) -> Result:
    """How one project advances against its calendar, with every problem in its plan: late, blocked or unassigned tasks,
    tasks that start before the one they wait for ends, and missed milestones. Use it to summarise a project or to look
    for coming delays."""
    facts, problems = await figures.progress(c.db, c.actor, x.project)
    notes = ["PROJECTION"] if "end_at_this_pace" in facts else []
    return Result(
        facts=facts, rows=problems[:ROWS], total=len(problems), link=f"officeProject/{x.project}", notes=notes
    )


@tool(MaybeProject, MANAGERS)
async def suggest_task_priorities(c: Context, x: MaybeProject) -> Result:
    """Unfinished tasks in the order they deserve attention, with the reasons. The order follows fixed rules: how late a
    task is, how soon it is due, and how many other tasks wait for it. Changes nothing."""
    day = await today(c.db)
    where = figures.open_tasks()
    if x.project:
        await projects.get(c.db, c.actor, x.project)
        where &= Project.reference == x.project
    rows = await tasks.rows_of(c.db, c.actor, where)
    after = aliased(Task)
    waiting = await c.db.execute(
        select(TaskDependency.predecessor_id, func.count())
        .join(after, after.id == TaskDependency.successor_id)
        .where(TaskDependency.predecessor_id.in_([t.id for t in rows]), after.status != "COMPLETED")
        .group_by(TaskDependency.predecessor_id)
    )
    held = {key: count for key, count in waiting}

    def judge(t: TaskRow) -> tuple[int, dict[str, Any]]:
        left = (t.deadline - day).days if t.deadline else None
        points, reasons = 0, []
        if left is not None and left < 0:
            points, reasons = 50 + min(-left, 30), ["LATE"]
        elif left is not None and left <= 7:
            points, reasons = 30 - 2 * left, ["DUE_SOON"]
        if held.get(t.id):
            points += 8 * min(held[t.id], 5)
            reasons.append("OTHERS_WAIT")
        if t.status == "BLOCKED":
            points += 10
            reasons.append("BLOCKED")
        fitting = "URGENT" if points >= 60 else "HIGH" if points >= 16 else "NORMAL"
        found = figures.task(t, day) | {"reasons": reasons, "suggested_priority": fitting}
        return points, found | ({"tasks_waiting": held[t.id]} if t.id in held else {})

    ranked = sorted((judge(t) for t in rows), key=lambda r: -r[0])
    worth = [found for points, found in ranked if points]
    return Result(rows=worth[:15], total=len(worth), link="officeTasks?view=table", notes=["SUGGESTION"])


@tool(MaybeProject, MANAGERS)
async def suggest_task_reassignments(c: Context, x: MaybeProject) -> Result:
    """Tasks that somebody else on the same team could take over, because nobody has them or because the person has more
    planned hours in one of the next four weeks than their capacity. Changes nothing. To carry out a suggestion, use
    apply_task_reassignment."""
    day = await today(c.db)
    where = figures.open_tasks() & managed_by(c.actor)
    if x.project:
        await projects.get(c.db, c.actor, x.project)
        where &= Project.reference == x.project
    rows = await tasks.rows_of(c.db, c.actor, where)
    team = await c.db.execute(
        select(Project.reference, Employee.id, User.full_name, Employee.weekly_capacity_hours)
        .join(ProjectMember, ProjectMember.employee_id == Employee.id)
        .join(Project, Project.id == ProjectMember.project_id)
        .join(User, User.id == Employee.user_id)
        .where(Project.reference.in_({t.project_reference for t in rows}), User.is_active)
    )
    teams: dict[str, set[int]] = {}
    people: dict[int, tuple[str, Decimal]] = {}
    for reference, key, name, capacity in team:
        teams.setdefault(reference, set()).add(key)
        people[key] = (name, capacity)
    busy = await loads(c.db, people, day)
    weeks = [monday(day) + timedelta(days=7 * n) for n in range(4)]
    planned = {key: {week: busy[key].weeks.get(week, Decimal(0)) for week in weeks} for key in people}
    estimates = {
        key: hours
        for key, hours in await c.db.execute(
            select(Task.id, Task.estimated_hours).where(Task.id.in_(t.id for t in rows))
        )
    }

    def work(t: TaskRow) -> dict[date, Decimal]:
        """What is left of a task, over the weeks until its deadline."""
        hours = estimates[t.id]
        if hours is None or t.deadline is None:
            return {}
        return spread(hours * (100 - t.completion_pct) / 100, t.start_date, t.deadline, day)

    def excess(key: int, week: date) -> Decimal:
        return planned[key][week] - people[key][1]

    found: list[dict[str, Any]] = []

    def suggest(t: TaskRow, reason: str, week: date) -> None:
        """The member of the same team with the most room, if the task still fits into their weeks."""
        parts, holder = work(t), t.assignee_id
        others = [
            key
            for key in teams.get(t.project_reference, ())
            if key != holder and all(excess(key, w) + parts.get(w, Decimal(0)) <= 0 for w in weeks)
        ]
        if not others:
            return
        best = min(others, key=lambda key: (excess(key, week), key))
        suggestion = figures.task(t, day) | {
            "reason": reason, "week_of": week, "hours_that_week": rounded(parts.get(week, Decimal(0))),
            "suggested_employee_id": best, "suggested_assignee": people[best][0],
            "their_hours": rounded(planned[best][week]), "their_capacity": people[best][1],
        }  # fmt: skip
        if holder in people:
            suggestion |= {"assignee_hours": rounded(planned[holder][week]), "assignee_capacity": people[holder][1]}
        for w in weeks:
            planned[best][w] += parts.get(w, Decimal(0))
            if holder in people:
                planned[holder][w] -= parts.get(w, Decimal(0))
        found.append(suggestion)

    # For a week with too much work, only as many tasks as it takes, starting with one that solves it alone.
    for week in weeks:
        for key in sorted(people, key=lambda key: -excess(key, week)):
            movable = {t.id: (t, hours) for t in rows if t.assignee_id == key and (hours := work(t).get(week))}
            for given in found:
                movable.pop(given["task_id"], None)
            while movable and (over := excess(key, week)) > 0:
                enough = [part for part in movable.values() if part[1] >= over]
                chosen, _ = min(enough, key=lambda p: p[1]) if enough else max(movable.values(), key=lambda p: p[1])
                del movable[chosen.id]
                suggest(chosen, "TOO_MUCH_WORK", week)
    for t in rows:
        if t.assignee_id is None:
            suggest(t, "NOBODY_ASSIGNED", weeks[0])
        elif t.assignee_id not in teams.get(t.project_reference, ()):
            suggest(t, "LEFT_TEAM", weeks[0])
    return Result(rows=found[:15], total=len(found), link="officeEmployees", notes=["SUGGESTION"])


class Reassignment(Input):
    task_id: int
    employee_id: Annotated[int, Field(description="Who should take the task over. They must be on the project's team")]
    reason: Place


async def _reassignment(c: Context, x: Reassignment) -> Preview:
    task = await tasks.get(c.db, c.actor, x.task_id)
    if not task.can_manage:
        raise not_found()
    person = await c.db.scalar(
        select(User.full_name)
        .join(Employee, Employee.user_id == User.id)
        .join(ProjectMember, ProjectMember.employee_id == Employee.id)
        .join(Project, Project.id == ProjectMember.project_id)
        .where(Employee.id == x.employee_id, Project.reference == task.project_reference, User.is_active)
    )
    if person is None:
        raise change.invalid("employee_id", "not_on_project", "This person is not on the project's team.")
    if task.assignee_id == x.employee_id:
        raise change.invalid("employee_id", "unchanged", "This person already has the task.")
    return Preview(
        title=task.name,
        reference=task.project_reference,
        link=f"officeTask/{task.id}",
        changes=[{"field": "assignee", "before": task.assignee_name, "after": person}],
        reason=x.reason,
        version=task.version,
    )


@tool(Reassignment, MANAGERS, "APPROVAL", _reassignment)
async def apply_task_reassignment(c: Context, x: Reassignment) -> Result:
    """Asks an administrator to give a task to another person on the project's team. Nothing changes until they approve
    it. Use it only when the user asked for the change."""
    await change.edit(c.db, c.actor, x.task_id, TaskEdit(assignee_id=x.employee_id, version=c.version or 0))
    row = await tasks.get(c.db, c.actor, x.task_id)
    return Result(
        facts={"task_id": row.id, "task": row.name, "assignee": row.assignee_name}, link=f"officeTask/{row.id}"
    )


class ArchiveProject(Input):
    project: OfProject
    reason: Place


async def _archiving(c: Context, x: ArchiveProject) -> Preview:
    p = await projects.get(c.db, c.actor, x.project)
    if p.is_archived:
        raise AppError(409, "PROJECT_ARCHIVED", "This project is already archived.")
    return Preview(
        title=p.title, reference=p.reference, link=f"officeProject/{p.reference}", reason=x.reason, version=p.version,
        changes=[{"field": "archived", "before": False, "after": True}],
    )  # fmt: skip


@tool(ArchiveProject, ADMIN, "APPROVAL", _archiving)
async def archive_project(c: Context, x: ArchiveProject) -> Result:
    """Asks an administrator to archive a project, which hides it from its client and from every list. This is also the
    answer when somebody wants to delete a project: a project is only deleted by hand, from the archive."""
    await manage.archive(c.db, c.actor, x.project, c.version or 0, True)
    return Result(facts={"project": x.project, "archived": True}, link="officeProjects?archived=true")


class ProjectReport(Input):
    title: Title
    commentary: Commentary
    period: figures.Period
    project: Annotated[OfProject | None, Field(description="Leave it out to report on all projects")] = None


async def save_report(
    c: Context, kind: str, title: str, commentary: str, content: dict[str, Any], notes: list[str],
    first: date | None = None, last: date | None = None, project_id: int | None = None, request_id: int | None = None,
) -> Result:  # fmt: skip
    row = AiReport(
        kind=kind, title=title, commentary=commentary, figures=plain(content) | {"notes": notes}, period_start=first,
        period_end=last, project_id=project_id, request_id=request_id, created_by=c.actor.user_id,
    )  # fmt: skip
    c.db.add(row)
    await c.db.flush()
    return Result(
        facts={"report_id": row.id, "title": title} | content["facts"], link=f"officeReport/{row.id}", notes=notes
    )


@tool(ProjectReport, MANAGERS, "ROUTINE")
async def generate_project_report(c: Context, x: ProjectReport) -> Result:
    """Saves an internal construction report for a day, a week or a month, on one project or on all of them. The
    application adds the figures. Look at the project first, so that your commentary is based on what the tools
    returned. Clients never see it."""
    first, last = figures.period_days(x.period, await today(c.db))
    key = None
    if x.project:
        content = await figures.project_report(c.db, c.actor, x.project, first, last)
        key = await c.db.scalar(select(Project.id).where(Project.reference == x.project))
    else:
        content = await figures.all_projects_report(c.db, c.actor, first, last)
    return await save_report(c, "project", x.title, x.commentary, content, ["INTERNAL"], first, last, key)
