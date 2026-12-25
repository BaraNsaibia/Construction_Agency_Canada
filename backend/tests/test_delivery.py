"""Projects, tasks and the people who do them."""

from datetime import date, timedelta
from decimal import Decimal

from conftest import Browser, Person, World, error

from app.modules.employees.workload import spread

SOON = str(date.today() + timedelta(days=1))
LAST_MONTH = str(date.today() - timedelta(days=30))


def team(world: World) -> tuple[Person, Person, str]:
    manager, member = world.person("PROJECT_MANAGER"), world.person("EMPLOYEE")
    return manager, member, world.project(world.person("CLIENT"), manager, member)


def add(browser: Browser, project: str, name: str = "Pour the slab", **values: object) -> int:
    answer = browser.post("/tasks", {"project": project, "name": name} | values)
    assert answer.status_code == 201, answer.text
    return answer.json()["id"]


def move(browser: Browser, task: int, status: str, **values: object):
    version = browser.get(f"/tasks/{task}").json()["version"]
    return browser.post(f"/tasks/{task}/status", {"status": status, "version": version} | values)


def test_progress_follows_the_tasks(world: World) -> None:
    manager, _, project = team(world)
    browser = manager.signed_in()
    progress = lambda: browser.get(f"/projects/{project}").json()["progress_pct"]  # noqa: E731
    one, two = add(browser, project, weight="3"), add(browser, project, "Raise the walls", weight="1")
    assert move(browser, one, "COMPLETED").status_code == 204
    assert float(progress()) == 75
    assert move(browser, two, "IN_PROGRESS", completion_pct=50).status_code == 204
    assert float(progress()) == 87.5
    assert browser.post(f"/projects/{project}/progress", {"progress_pct": "40"}).status_code == 422
    assert browser.post(f"/projects/{project}/progress", {"progress_pct": "40", "reason": "Survey"}).status_code == 204
    assert float(progress()) == 40
    assert browser.post(f"/projects/{project}/progress", {"progress_pct": None}).status_code == 204
    assert float(progress()) == 87.5
    # Work that is reopened says how much is left to do.
    assert error(move(browser, one, "IN_PROGRESS")) == "VALIDATION_FAILED"
    assert move(browser, one, "IN_PROGRESS", completion_pct=20).status_code == 204
    history = browser.get(f"/projects/{project}").json()["progress_history"]
    assert float(progress()) == 27.5 and len(history) == 5 and history[2]["reason"] == "Survey"


def test_an_employee_reports_on_their_own_tasks_and_a_manager_completes_them(world: World) -> None:
    manager, member, project = team(world)
    boss, worker = manager.signed_in(), member.signed_in()
    task = add(boss, project, assignee_id=member.profile_id)
    other = add(boss, project, "Order the glass")
    assert worker.get("/notifications").json()["items"][0]["kind"] == "TASK_ASSIGNED"
    assert [t["id"] for t in worker.get("/tasks", params={"mine": True}).json()["items"]] == [task]
    assert move(worker, other, "IN_PROGRESS").status_code == 403
    assert error(move(worker, task, "BLOCKED")) == "VALIDATION_FAILED"
    assert move(worker, task, "BLOCKED", blocked_reason="No concrete").status_code == 204
    assert boss.get("/notifications").json()["items"][0]["params"]["status"] == "BLOCKED"
    assert error(move(worker, task, "COMPLETED")) == "MANAGER_COMPLETES"
    assert move(worker, task, "UNDER_REVIEW", completion_pct=100).status_code == 204
    assert move(boss, task, "COMPLETED").status_code == 204
    assert error(move(worker, task, "IN_PROGRESS", completion_pct=5)) == "MANAGER_COMPLETES"
    assert worker.patch(f"/tasks/{task}", {"name": "Mine", "version": 1}).status_code == 403
    steps = [(s["before"], s["after"]) for s in boss.get(f"/tasks/{task}").json()["history"] if s["after"]]
    assert steps == [("UNDER_REVIEW", "COMPLETED"), ("BLOCKED", "UNDER_REVIEW"), ("TODO", "BLOCKED")]
    outsider = world.person("PROJECT_MANAGER").signed_in()
    assert outsider.get(f"/tasks/{task}").status_code == 404
    assert outsider.post(f"/tasks/{task}/status", {"status": "TODO", "version": 1}).status_code == 404


def test_tasks_wait_for_each_other_but_never_in_a_circle(world: World) -> None:
    manager, _, project = team(world)
    browser = manager.signed_in()
    slab = add(browser, project)
    walls = add(browser, project, "Raise the walls", predecessors=[slab])
    assert error(move(browser, walls, "COMPLETED")) == "WAITS_FOR_TASK"
    assert error(browser.patch(f"/tasks/{slab}", {"predecessors": [walls], "version": 1})) == "DEPENDENCY_LOOP"
    assert error(browser.patch(f"/tasks/{slab}", {"predecessors": [slab], "version": 1})) == "VALIDATION_FAILED"
    elsewhere = add(browser, world.project(manager=manager))
    assert error(browser.patch(f"/tasks/{slab}", {"predecessors": [elsewhere], "version": 1})) == "VALIDATION_FAILED"
    plan = browser.get(f"/projects/{project}/schedule").json()
    assert {t["id"]: t["predecessors"] for t in plan["tasks"]} == {slab: [], walls: [slab]}
    assert [t["id"] for t in browser.get(f"/tasks/{slab}").json()["successors"]] == [walls]
    assert move(browser, slab, "COMPLETED").status_code == move(browser, walls, "COMPLETED").status_code == 204


def test_an_edit_changes_only_what_was_sent_and_notices_older_pages(world: World) -> None:
    manager, _, project = team(world)
    browser = manager.signed_in()
    task = add(browser, project, description="With drains", start_date="2090-01-01", deadline="2090-01-31")
    assert browser.patch(f"/tasks/{task}", {"deadline": "2090-02-05", "version": 1}).status_code == 204
    after = browser.get(f"/tasks/{task}").json()
    assert (after["description"], after["deadline"], after["name"]) == ("With drains", "2090-02-05", "Pour the slab")
    assert error(browser.patch(f"/tasks/{task}", {"deadline": "2090-03-01", "version": 1})) == "CHANGED_MEANWHILE"
    for bad in ({"deadline": "2089-01-01"}, {"assignee_id": world.person("EMPLOYEE").profile_id}, {"milestone_id": 1}, {"name": ""}):  # fmt: skip
        assert error(browser.patch(f"/tasks/{task}", bad | {"version": after["version"]})) == "VALIDATION_FAILED"
    assert browser.get(f"/tasks/{task}").json()["version"] == after["version"]


def test_late_and_close_deadlines_are_announced_once(world: World) -> None:
    from app.core.db import get_sessionmaker
    from app.modules.tasks.service import announce_deadlines

    manager, member, project = team(world)
    browser = manager.signed_in()
    late = add(browser, project, "Late", deadline=LAST_MONTH, assignee_id=member.profile_id)
    add(browser, project, "Close", deadline=SOON, assignee_id=member.profile_id)

    def announce() -> None:
        async def run() -> None:
            async with get_sessionmaker().begin() as db:
                await announce_deadlines(db)

        world.loop.run_until_complete(run())

    def heard(person: Person) -> list[str]:
        found = person.signed_in().get("/notifications").json()["items"]
        return sorted(n["kind"] for n in found if n["kind"] in ("TASK_DUE", "TASK_LATE"))

    announce()
    announce()
    assert heard(member) == ["TASK_DUE", "TASK_LATE"] and heard(manager) == ["TASK_LATE"]
    assert [t["id"] for t in browser.get("/tasks", params={"project": project, "late": True}).json()["items"]] == [late]
    version = browser.get(f"/tasks/{late}").json()["version"]
    browser.patch(f"/tasks/{late}", {"deadline": str(date.today() - timedelta(days=2)), "version": version})
    announce()
    assert heard(member) == ["TASK_DUE", "TASK_LATE", "TASK_LATE"]


def test_a_manager_runs_the_plan_and_only_administrators_touch_the_money(world: World) -> None:
    manager, member, project = team(world)
    browser, admin = manager.signed_in(), world.person("ADMIN").signed_in()
    now = browser.get(f"/projects/{project}").json()
    values = {"title": "Quay house", "category": "house", "location": "Ottawa", "version": now["version"]}
    assert browser.patch(f"/projects/{project}", values | {"budget": "900000"}).status_code == 403
    assert browser.patch(f"/projects/{project}", values).status_code == 204
    after = admin.get(f"/projects/{project}").json()
    assert (after["title"], after["budget"]) == ("Quay house", "500000.00") and after["client"]
    change = values | {"budget": "900000", "client_id": after["client"]["id"], "version": after["version"]}
    assert admin.patch(f"/projects/{project}", change).status_code == 204
    log = next(a for a in admin.get("/activity").json()["items"] if a["action"] == "project.edited")
    assert (log["changes"]["before"], log["changes"]["after"]) == ({"budget": "500000.00"}, {"budget": "900000"})
    assert member.signed_in().patch(f"/projects/{project}", values).status_code == 403
    cost = {"category": "MATERIAL", "description": "Steel", "amount": "1200.50", "incurred_on": "2026-01-10"}
    assert browser.post(f"/projects/{project}/costs", cost).status_code == 204
    assert browser.get(f"/projects/{project}/costs").json()["spent"] == "1200.50"


def test_the_team_of_a_project(world: World) -> None:
    manager, member, project = team(world)
    browser = manager.signed_in()
    task = add(browser, project, assignee_id=member.profile_id)
    path = f"/projects/{project}/members"
    assert error(browser.delete(f"{path}/{member.profile_id}")) == "MEMBER_HAS_TASKS"
    assert move(browser, task, "COMPLETED").status_code == 204
    assert browser.delete(f"{path}/{member.profile_id}").status_code == 204
    assert member.signed_in().get(f"/projects/{project}").status_code == 404
    assert error(browser.delete(f"{path}/{manager.profile_id}")) == "LAST_MANAGER"
    assert error(browser.call("PUT", f"{path}/{member.profile_id}", json={"role": "MANAGER"})) == "VALIDATION_FAILED"
    second = world.person("PROJECT_MANAGER")
    assert browser.call("PUT", f"{path}/{second.profile_id}", json={"role": "MANAGER"}).status_code == 204
    assert browser.delete(f"{path}/{manager.profile_id}").status_code == 204
    assert browser.get(f"/projects/{project}").status_code == 404


def test_news_milestones_and_files_reach_the_client_only_when_released(world: World) -> None:
    client, manager = world.person("CLIENT"), world.person("PROJECT_MANAGER")
    project, browser, reader = world.project(client, manager), manager.signed_in(), client.signed_in()
    page = lambda: reader.get(f"/portal/projects/{project}").text  # noqa: E731
    browser.post(f"/projects/{project}/updates", {"title": "Crane is up", "body": "It arrived."})
    browser.post(f"/projects/{project}/milestones", {"title": "Roof closed", "due_on": "2090-01-01"})
    upload = browser.call(
        "POST", f"/projects/{project}/files?category=CONTRACT", content=b"%PDF-1.7\nsecret", headers={"X-File-Name": "contract.pdf"}
    )  # fmt: skip
    assert upload.status_code == 204, upload.text
    assert not any(word in page() for word in ("Crane", "Roof", "contract"))
    detail = browser.get(f"/projects/{project}").json()
    update, milestone = detail["updates"][0]["id"], detail["milestones"][0]["id"]
    browser.patch(f"/projects/{project}/updates/{update}", {"title": "Crane is up", "body": "Yes.", "release": True})
    again = browser.patch(f"/projects/{project}/updates/{update}", {"title": "X", "body": "X"})
    assert error(again) == "ALREADY_SHARED"
    browser.patch(f"/projects/{project}/milestones/{milestone}", {"title": "Roof closed", "due_on": "2090-01-01", "client_visible": True})  # fmt: skip
    (file,) = browser.get(f"/projects/{project}/files").json()
    assert browser.post(f"/documents/{file['id']}/release").status_code == 204
    assert all(word in page() for word in ("Crane", "Roof", "contract"))
    assert {n["kind"] for n in reader.get("/notifications").json()["items"]} >= {"PROJECT_UPDATE", "DOCUMENT_RELEASED"}
    assert browser.post(f"/documents/{file['id']}/withhold").status_code == 204
    assert "contract" not in page()
    assert reader.get(f"/portal/documents/{file['id']}/content").status_code == 404


def test_employees_see_plans_but_not_contracts(world: World) -> None:
    manager, member, project = team(world)
    browser, worker = manager.signed_in(), member.signed_in()

    def send(who: Browser, category: str) -> int:
        path = f"/projects/{project}/files?category={category}"
        return who.call("POST", path, content=b"%PDF-1.7\n" + category.encode(), headers={"X-File-Name": f"{category}.pdf"}).status_code  # fmt: skip

    assert [send(browser, c) for c in ("CONTRACT", "PLAN")] == [204, 204]
    assert [send(worker, c) for c in ("INVOICE", "PHOTOGRAPH")] == [403, 204]
    files = {f["category"]: f for f in browser.get(f"/projects/{project}/files").json()}
    seen = {f["category"]: f["can_edit"] for f in worker.get("/documents").json()["items"]}
    assert seen == {"PLAN": False, "PHOTOGRAPH": True}
    assert worker.get(f"/documents/{files['CONTRACT']['id']}/content").status_code == 404
    assert worker.get(f"/documents/{files['PLAN']['id']}/content").status_code == 200
    assert worker.delete(f"/documents/{files['PLAN']['id']}").status_code == 403
    assert worker.post(f"/documents/{files['PHOTOGRAPH']['id']}/release").status_code == 403
    assert worker.delete(f"/documents/{files['PHOTOGRAPH']['id']}").status_code == 204


def test_archiving_and_deleting_have_safeguards(world: World) -> None:
    admin, client = world.person("ADMIN").signed_in(), world.person("CLIENT")
    project = world.project(client)
    version = lambda: admin.get(f"/projects/{project}").json()["version"]  # noqa: E731
    typed = lambda text: admin.post(f"/projects/{project}/delete", {"reference": text, "version": version()})  # noqa: E731
    assert error(typed(project)) == "ARCHIVE_FIRST"
    assert admin.post(f"/projects/{project}/archive?version={version()}").status_code == 204
    assert client.signed_in().get("/portal/projects").json() == []
    assert project not in admin.get("/projects?page_size=100").text
    assert project in admin.get("/projects?page_size=100&archived=true").text
    assert error(admin.post("/tasks", {"project": project, "name": "X"})) == "PROJECT_ARCHIVED"
    assert error(typed("PRJ-0000-0000")) == "VALIDATION_FAILED"
    key = world.sql("SELECT id FROM projects WHERE reference = %s", project)
    world.sql("INSERT INTO messages (author_id, project_id, body) VALUES (%s, %s, 'Hello')", client.user_id, key)
    assert error(typed(project)) == "PROJECT_HAS_RECORDS"
    world.sql("DELETE FROM messages WHERE project_id = %s", key)
    assert typed(project).status_code == 204
    assert admin.get(f"/projects/{project}").status_code == 404


def test_a_project_is_completed_when_its_tasks_are(world: World) -> None:
    manager, _, project = team(world)
    browser = manager.signed_in()
    task = add(browser, project)
    finish = lambda: browser.post(  # noqa: E731
        f"/projects/{project}/status",
        {"status": "COMPLETED", "version": browser.get(f"/projects/{project}").json()["version"]},
    )
    assert error(finish()) == "TASKS_OPEN"
    move(browser, task, "COMPLETED")
    assert finish().status_code == 204
    assert browser.get(f"/projects/{project}").json()["completed_on"] == str(world.sql("SELECT (now() AT TIME ZONE 'America/Toronto')::date"))  # fmt: skip


def test_work_is_spread_over_the_days_that_are_left() -> None:
    monday = date(2026, 1, 5)
    plan = spread(Decimal(40), monday, date(2026, 1, 16), monday)
    assert plan == {monday: Decimal(20), date(2026, 1, 12): Decimal(20)}
    assert spread(Decimal(8), None, date(2025, 12, 1), monday) == {monday: Decimal(8)}
    assert spread(Decimal(8), None, date(2026, 1, 11), date(2026, 1, 10)) == {monday: Decimal(8)}


def test_the_workload_of_the_team(world: World) -> None:
    manager, member, project = team(world)
    browser, admin = manager.signed_in(), world.person("ADMIN").signed_in()
    add(browser, project, assignee_id=member.profile_id, estimated_hours="12", deadline=LAST_MONTH)
    add(browser, project, "No estimate", assignee_id=member.profile_id, deadline=SOON)
    path = f"/employees/{member.profile_id}"
    seen = browser.get(path).json()
    assert (seen["this_week"], seen["open_tasks"], seen["late_tasks"], seen["unplanned_tasks"]) == ("12.0", 2, 1, 1)
    assert [p["reference"] for p in seen["on_projects"]] == [project] and len(seen["weeks"]) == 8
    values = {"name": "Sam Roy", "job_title": "Site supervisor", "skills": ["Concrete"], "weekly_capacity_hours": "32", "takes_appointments": True}  # fmt: skip
    assert browser.patch(path, values).status_code == 403
    assert admin.patch(path, values).status_code == 204
    found = admin.get("/employees", params={"q": "concrete", "sort": "-open_tasks"}).json()["items"]
    assert (member.profile_id, "32.0") in [(e["id"], e["weekly_capacity_hours"]) for e in found]
    either = admin.get("/employees", params={"role": ["PROJECT_MANAGER", "ADMIN"], "page_size": 100}).json()["items"]
    assert {e["role"] for e in either} == {"PROJECT_MANAGER", "ADMIN"}
    stranger = world.person("PROJECT_MANAGER").signed_in().get(path).json()
    assert stranger["open_tasks"] == 2 and stranger["tasks"] == [] and stranger["on_projects"] == []
