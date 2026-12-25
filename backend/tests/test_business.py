"""Remarks, website content, figures and the records explorer."""

import csv
import io

import pytest
from conftest import World, error

from app.modules.records.registry import TABLES
from app.modules.records.service import cell

PNG = b"\x89PNG\r\n\x1a\n" + b"\0" * 40


def remark(world: World, client, project: str | None = None, subject: str = "Dust") -> str:
    data = {"category": "REMARK", "subject": subject, "description": "Everywhere", "project": project}
    return client.signed_in().post("/portal/complaints", data).json()["reference"]


def test_a_remark_is_sorted_assigned_and_answered(world: World) -> None:
    client, manager, member = world.person("CLIENT"), world.person("PROJECT_MANAGER"), world.person("EMPLOYEE")
    project = world.project(client, manager)
    reference, team, worker = remark(world, client, project), manager.signed_in(), member.signed_in()
    assert worker.get("/complaints").json()["total"] == 0
    data = {"category": "TECHNICAL_ISSUE", "assignee_id": member.profile_id, "version": 1}
    assert team.patch(f"/complaints/{reference}", data).status_code == 204
    assert error(team.patch(f"/complaints/{reference}", data)) == "CHANGED_MEANWHILE"
    seen = worker.get(f"/complaints/{reference}").json()
    assert (seen["category"], seen["client_name"], seen["can_sort"]) == ("TECHNICAL_ISSUE", seen["client_name"], False)
    assert worker.patch(f"/complaints/{reference}", data | {"version": 2}).status_code == 403
    assert worker.post(f"/complaints/{reference}/status", {"status": "UNDER_REVIEW", "version": 2}).status_code == 204
    assert worker.post(f"/complaints/{reference}/notes", {"body": "Neighbour's dust"}).status_code == 204
    assert "Neighbour" not in client.signed_in().get(f"/portal/complaints/{reference}").text
    assert worker.get("/notifications").json()["items"][0]["kind"] == "COMPLAINT_ASSIGNED"
    found = team.get("/complaints", params={"q": "dust", "status": "UNDER_REVIEW"}).json()["items"]
    assert [c["assignee_id"] for c in found] == [member.profile_id]


def test_only_published_projects_reach_the_website(world: World) -> None:
    world.sql("INSERT INTO company_settings (name, email, phone, address) VALUES ('Corbel', 'a@corbel.example', '514-555-0100', 'X') ON CONFLICT DO NOTHING")  # fmt: skip
    client, admin, visitor = world.person("CLIENT"), world.person("ADMIN").signed_in(), world.visitor()
    project = world.project(client)
    path, slug = f"/projects/{project}/website", project.lower()
    admin.call("POST", f"/projects/{project}/files?category=PHOTOGRAPH", content=PNG, headers={"X-File-Name": "a.png"})
    picture = admin.get(f"/projects/{project}/files").json()[0]["id"]
    site = lambda: visitor.get("/public/site")  # noqa: E731
    assert slug not in site().text
    assert visitor.get(f"/public/projects/{slug}/image").status_code == 404
    page = {"is_public": True, "slug": slug, "summary_en": "A bridge", "cover_document_id": picture, "version": 1}
    assert error(admin.call("PUT", path, json=page)) == "VALIDATION_FAILED"
    page |= {"summary_fr": "Un pont"}
    assert admin.call("PUT", path, json=page | {"cover_document_id": 999999}).status_code == 422
    assert admin.call("PUT", path, json=page).status_code == 204
    (shown,) = [p for p in site().json()["projects"] if p["slug"] == slug]
    assert (shown["summary_fr"], shown["has_image"]) == ("Un pont", True)
    assert not any(private in site().text for private in ("budget", "500000", project, client.email))
    assert visitor.get(f"/public/projects/{slug}/image").content == PNG
    world.sql("UPDATE projects SET status = 'ON_HOLD' WHERE reference = %s", project)
    assert slug not in site().text and visitor.get(f"/public/projects/{slug}/image").status_code == 404
    manager = world.person("PROJECT_MANAGER")
    assert manager.signed_in().call("PUT", path, json=page).status_code == 403


def test_setup_is_kept_and_reaches_the_forms(world: World) -> None:
    admin, code = world.person("ADMIN").signed_in(), world.service()
    names = {"name_en": "Roofing", "name_fr": "Toiture", "is_active": False}
    assert code in world.visitor().get("/public/site").text
    assert admin.patch(f"/services/{code}", names).status_code == 204
    assert code not in world.visitor().get("/public/site").text
    price = {"name": "Concrete 30 MPa", "category": "MATERIAL", "unit": "m³", "unit_price": "215.00", "source": "Supplier list", "priced_on": "2026-01-05"}  # fmt: skip
    assert admin.post("/cost-items", price | {"code": "CONC-30"}).status_code == 204
    assert error(admin.post("/cost-items", price | {"code": "CONC-30"})) == "CODE_IN_USE"
    assert admin.patch("/cost-items/CONC-30", price | {"unit_price": "220.00"}).status_code == 204
    found = world.person("PROJECT_MANAGER").signed_in().get("/cost-items", params={"q": "30 mpa"}).json()["items"]
    assert [i["unit_price"] for i in found if i["code"] == "CONC-30"] == ["220.00"]
    company = {"name": "Corbel", "email": "hello@corbel.example", "phone": "514-555-0142", "address": "1 rue X", "social_links": [{"name": "LinkedIn", "url": "https://example.com/corbel"}]}  # fmt: skip
    assert admin.patch("/company", company).status_code == 204
    assert world.visitor().get("/public/site").json()["company"]["social_links"][0]["name"] == "LinkedIn"
    bad = company | {"social_links": [{"name": "X", "url": "javascript:alert(1)"}]}
    assert admin.patch("/company", bad).status_code == 422


def test_a_new_installation_starts_empty_and_can_be_filled(world: World) -> None:
    world.sql("DELETE FROM company_settings")
    admin, visitor = world.person("ADMIN").signed_in(), world.visitor()
    assert admin.get("/company").json() is None
    # The website works before anything was entered, and invents nothing.
    assert visitor.get("/public/site").status_code == 200 and visitor.get("/public/site").json()["company"] is None
    figure = {"value_en": "3", "label_en": "houses", "value_fr": "3", "label_fr": "maisons"}
    company = {"name": "Corbel", "email": "a@corbel.example", "phone": "514-555-0142", "address": "1 rue X"}
    assert admin.patch("/company", company | {"figures": [figure | {"label_fr": " "}]}).status_code == 422
    assert admin.patch("/company", company | {"figures": [figure] * 5}).status_code == 422
    assert admin.patch("/company", company).status_code == 204
    shown = visitor.get("/public/site").json()["company"]
    assert (shown["name"], shown["figures"], shown["is_demonstration"]) == ("Corbel", [], False)
    assert admin.patch("/company", company | {"figures": [figure]}).status_code == 204
    assert visitor.get("/public/site").json()["company"]["figures"] == [figure]
    assert admin.get("/company").json()["currency"] == "CAD"
    world.sql("DELETE FROM company_settings")


def test_website_messages_are_worked_off(world: World) -> None:
    admin = world.person("ADMIN").signed_in()
    world.visitor().post("/public/contact", {"name": "Zoe", "email": "zoe@corbel.example", "message": "Do you build saunas?"})  # fmt: skip
    (message,) = admin.get("/enquiries", params={"q": "sauna", "handled": False}).json()["items"]
    assert admin.post(f"/enquiries/{message['id']}/handled", {"handled": True}).status_code == 204
    assert admin.get("/enquiries", params={"q": "sauna", "handled": False}).json()["total"] == 0
    assert admin.get("/enquiries", params={"q": "sauna"}).json()["items"][0]["handled_by"]


@pytest.mark.parametrize("role", ["ADMIN", "PROJECT_MANAGER", "EMPLOYEE"])
def test_every_figure_equals_the_list_behind_it(world: World, role: str) -> None:
    person, client = world.person(role), world.person("CLIENT")
    browser = person.signed_in()
    project = world.project(client, manager=person if role == "PROJECT_MANAGER" else None, member=person if role == "EMPLOYEE" else None)  # fmt: skip
    key = world.sql("SELECT id FROM projects WHERE reference = %s", project)
    world.sql("INSERT INTO tasks (project_id, name, deadline) VALUES (%s, 'Late', '2020-01-01')", key)
    world.sql("INSERT INTO tasks (project_id, name, status, completed_on, completion_pct) VALUES (%s, 'Done', 'COMPLETED', '2020-01-01', 100)", key)  # fmt: skip
    world.request(client, person if role == "PROJECT_MANAGER" else None)
    world.request(client, person if role == "PROJECT_MANAGER" else None, status="APPROVED")
    remark(world, client, project)
    seen = browser.get("/analytics/overview").json()
    total = lambda path, **params: browser.get(path, params=params).json()["total"]  # noqa: E731
    counts = seen["counts"]
    assert counts["projects"] == total("/projects")
    assert counts["active_projects"] == total("/projects", status="IN_PROGRESS")
    assert counts["completed_projects"] == total("/projects", status="COMPLETED")
    assert counts["tasks"] == total("/tasks")
    assert counts["completed_tasks"] == total("/tasks", status="COMPLETED")
    assert counts["overdue_tasks"] == total("/tasks", late=True) >= 1
    assert counts["unresolved_complaints"] == total("/complaints", status=["NEW", "UNDER_REVIEW", "IN_PROGRESS"])
    assert sum(s["count"] for s in seen["tasks_by_status"]) == counts["tasks"]
    assert sum(s["count"] for s in seen["projects_by_status"]) == counts["projects"]
    assert len(seen["requests_by_month"]) == 12
    if role == "EMPLOYEE":
        assert counts["pending_requests"] == 0
    else:
        assert counts["pending_requests"] == total("/requests", status=["NEW", "UNDER_REVIEW", "INFO_REQUESTED"]) >= 1
        assert counts["approved_requests"] == total("/requests", status=["APPROVED", "CONVERTED"]) >= 1
        assert seen["requests_by_month"][-1]["received"] >= 2
    if role == "ADMIN":
        assert counts["clients"] == total("/clients") and counts["employees"] == total("/employees", is_active=True)
        assert seen["activity"]
    else:
        assert counts["clients"] is counts["employees"] is seen["activity"] is None


def test_every_table_can_be_read_sorted_filtered_and_exported(world: World) -> None:
    client = world.person("CLIENT")
    project = world.project(client, world.person("PROJECT_MANAGER"))
    remark(world, client, project)
    world.request(client)
    admin = world.person("ADMIN").signed_in()
    for name, table in TABLES.items():
        page = admin.get(f"/records/{name}").json()
        for column in page["columns"]:
            if column["kind"] != "json":
                assert admin.get(f"/records/{name}", params={"sort": column["name"]}).status_code == 200, column
        for option in page["options"]:
            assert admin.get(f"/records/{name}", params={"only": option, "q": "x"}).status_code == 200
        file = admin.get(f"/records/{name}/export")
        rows = list(csv.reader(io.StringIO(file.text.removeprefix("\ufeff"))))
        assert rows[0] == ["id", *(c.name for c in table.columns)]
        assert len(rows) - 1 == admin.get(f"/records/{name}").json()["total"], name
        if page["items"]:
            one = admin.get(f"/records/{name}/{page['items'][0]['id']}").json()
            assert len(one["columns"]) == len(table.columns)
        text = file.text + str(page)
        assert not any(secret in text for secret in ("password", "$argon2", "token", "storage"))
    assert admin.get("/records/sessions").status_code == admin.get("/records/activity_logs").status_code == 404
    assert "records.exported" in admin.get("/activity").text


def test_an_export_never_carries_a_formula() -> None:
    assert [cell(v) for v in ("=1+1", " @SUM(A1)", "-3", -3, "Ana", None, True)] == ["'=1+1", "' @SUM(A1)", "'-3", "-3", "Ana", "", "yes"]  # fmt: skip
