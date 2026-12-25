"""Who can reach what. One client can never reach another's records."""

import pytest
from conftest import Browser, World, error

from app.main import create_app

PUBLIC = {
    ("GET", "/health"), ("POST", "/auth/register"), ("POST", "/auth/login"), ("POST", "/auth/verify-email"),
    ("POST", "/auth/forgot-password"), ("POST", "/auth/reset-password"),
    ("POST", "/public/requests"), ("POST", "/public/contact"), ("GET", "/public/site"),
    ("GET", "/public/projects/{slug}/image"),
}  # fmt: skip
EVERYONE = {
    ("POST", "/auth/logout"),
    ("GET", "/auth/me"),
    ("PATCH", "/auth/me"),
    ("POST", "/auth/change-password"),
    ("GET", "/auth/sessions"),
    ("DELETE", "/auth/sessions/{session_id}"),
    ("GET", "/notifications"),
    ("GET", "/notifications/unread"),
    ("POST", "/notifications/read"),
    ("GET", "/events"),
    # Each person has their own assistants and conversations. Which tools those have is tested in test_assistant.py.
    ("GET", "/assistant"),
    *((m, "/assistant/conversations") for m in ("GET", "POST")),
    ("GET", "/assistant/conversations/{key}"),
    ("POST", "/assistant/conversations/{key}/messages"),
    *(("POST", f"/assistant/actions/{{key}}/{step}") for step in ("confirm", "decline")),
}
CLIENT = {
    ("GET", "/portal/projects"),
    ("GET", "/portal/projects/{reference}"),
    *((m, "/portal/projects/{reference}/rating") for m in ("PUT", "DELETE")),
    ("GET", "/portal/requests"),
    ("GET", "/portal/requests/{reference}"),
    ("POST", "/portal/requests"),
    ("POST", "/portal/requests/{reference}/withdraw"),
    ("POST", "/portal/requests/{reference}/files"),
    ("GET", "/portal/appointment-types"),
    ("GET", "/portal/availability"),
    ("GET", "/portal/reservations"),
    ("POST", "/portal/reservations"),
    ("POST", "/portal/reservations/{reference}/cancel"),
    ("POST", "/portal/reservations/{reference}/reschedule"),
    ("GET", "/portal/complaints"),
    ("POST", "/portal/complaints"),
    ("GET", "/portal/complaints/{reference}"),
    ("POST", "/portal/complaints/{reference}/files"),
    ("GET", "/portal/documents"),
    ("GET", "/portal/documents/{document_id}/content"),
    ("GET", "/portal/messages"),
    ("GET", "/portal/projects/{reference}/model"),
    ("GET", "/portal/projects/{reference}/model/file"),
    ("POST", "/portal/quotations/{reference}/accept"),
    ("POST", "/portal/quotations/{reference}/decline"),
    *(
        (m, f"/portal/{kind}/{{reference}}/messages")
        for m in ("GET", "POST")
        for kind in ("projects", "requests", "complaints")
    ),
}
STAFF = {
    ("GET", "/projects"),
    ("GET", "/projects/{reference}"),
    ("GET", "/projects/{reference}/files"),
    ("POST", "/projects/{reference}/files"),
    ("GET", "/projects/{reference}/schedule"),
    ("GET", "/tasks"),
    ("GET", "/tasks/{task_id}"),
    ("POST", "/tasks/{task_id}/status"),
    ("POST", "/tasks/{task_id}/files"),
    ("GET", "/documents"),
    ("GET", "/documents/{document_id}/content"),
    ("PATCH", "/documents/{document_id}"),
    ("DELETE", "/documents/{document_id}"),
    ("POST", "/complaints/{reference}/status"),
    *((m, f"/{kind}/{{reference}}/notes") for m in ("GET", "POST") for kind in ("projects", "requests", "complaints")),
    ("GET", "/complaints"),
    ("GET", "/complaints/{reference}"),
    ("GET", "/reservations"),
    ("GET", "/reservations/{reference}"),
    ("POST", "/reservations/{reference}/{step}"),
    ("POST", "/reservations/{reference}/move"),
    ("GET", "/availability"),
    ("GET", "/appointment-types"),
    ("GET", "/services"),
    ("GET", "/analytics/overview"),
    ("GET", "/desk"),
    ("GET", "/search"),
    ("GET", "/models"),
    ("GET", "/projects/{reference}/model"),
    ("GET", "/projects/{reference}/model/revisions/{revision}/file"),
    ("GET", "/projects/{reference}/model/components/{component_id}"),
    *(
        (m, f"/{kind}/{{reference}}/messages")
        for m in ("GET", "POST")
        for kind in ("projects", "requests", "complaints")
    ),
}
MANAGERS = {
    ("GET", "/requests"),
    ("GET", "/requests/{reference}"),
    ("POST", "/requests/{reference}/status"),
    ("POST", "/requests/{reference}/quotations"),
    ("GET", "/quotations"),
    ("GET", "/ratings"),
    ("GET", "/ratings/summary"),
    ("GET", "/cost-items"),
    ("PATCH", "/complaints/{reference}"),
    *((m, "/quotations/{reference}") for m in ("GET", "PATCH", "DELETE")),
    ("POST", "/tasks"),
    ("PATCH", "/tasks/{task_id}"),
    ("DELETE", "/tasks/{task_id}"),
    ("GET", "/employees"),
    ("GET", "/employees/{employee_id}"),
    ("GET", "/clients"),
    ("GET", "/clients/{client_id}"),
    ("PATCH", "/projects/{reference}"),
    ("POST", "/projects/{reference}/status"),
    ("POST", "/projects/{reference}/progress"),
    *((m, "/projects/{reference}/members/{employee_id}") for m in ("PUT", "DELETE")),
    *(("POST", f"/projects/{{reference}}/{part}") for part in ("milestones", "updates", "costs")),
    *((m, f"/projects/{{reference}}/{part}/{{key}}") for m in ("PATCH", "DELETE") for part in ("milestones", "updates")),
    ("GET", "/projects/{reference}/costs"),
    ("POST", "/projects/{reference}/model/files"),
    ("POST", "/projects/{reference}/model/revisions/{revision}/publish"),
    ("DELETE", "/projects/{reference}/model/revisions/{revision}"),
    ("PUT", "/projects/{reference}/model/release"),
    ("POST", "/projects/{reference}/model/links"),
    ("PATCH", "/projects/{reference}/model/components"),
    ("DELETE", "/projects/{reference}/costs/{key}"),
    ("POST", "/documents/{document_id}/release"),
    ("POST", "/documents/{document_id}/withhold"),
    ("GET", "/assistant/actions"),
    ("GET", "/assistant/reports"),
    ("GET", "/assistant/reports/{key}"),
}  # fmt: skip
ADMIN = {
    *(("POST", f"/requests/{{reference}}/{step}") for step in ("approve", "reject", "assign", "convert")),
    ("POST", "/quotations/{reference}/issue"),
    *(("POST", f"/ratings/{{rating_id}}/{step}") for step in ("publish", "withhold")),
    ("POST", "/projects"),
    *(("POST", f"/projects/{{reference}}/{step}") for step in ("archive", "restore", "delete")),
    ("PATCH", "/clients/{client_id}"),
    ("PATCH", "/employees/{employee_id}"),
    ("GET", "/users"),
    ("POST", "/users"),
    ("POST", "/users/{user_id}/activate"),
    ("POST", "/users/{user_id}/deactivate"),
    ("POST", "/users/{user_id}/role"),
    ("GET", "/activity"),
    ("POST", "/reservations"),
    ("POST", "/appointment-types"),
    ("PATCH", "/appointment-types/{code}"),
    ("GET", "/working-hours"),
    ("PUT", "/working-hours"),
    ("GET", "/closures"),
    ("POST", "/closures"),
    ("DELETE", "/closures/{closure_id}"),
    ("POST", "/services"),
    ("PATCH", "/services/{code}"),
    ("GET", "/company"),
    ("PATCH", "/company"),
    ("POST", "/cost-items"),
    ("PATCH", "/cost-items/{code}"),
    ("GET", "/enquiries"),
    ("POST", "/enquiries/{enquiry_id}/handled"),
    ("GET", "/projects/{reference}/website"),
    ("PUT", "/projects/{reference}/website"),
    ("GET", "/records/{table}"),
    ("GET", "/records/{table}/export"),
    ("GET", "/records/{table}/{key}"),
    *(("POST", f"/assistant/approvals/{{key}}/{step}") for step in ("approve", "reject")),
}

ROUTES = {
    (method.upper(), path.removeprefix("/api/v1"))
    for path, methods in create_app().openapi()["paths"].items()
    for method in methods
}


def try_route(browser: Browser, method: str, path: str) -> int:
    body = (
        {"role": "EMPLOYEE", "full_name": "X", "email": "never@corbel.example", "job_title": "X"}
        if path.startswith("/users")
        else {}
    )
    address = (
        path.replace("{user_id}", "999999")
        .replace("{client_id}", "999999")
        .replace("{employee_id}", "999999")
        .replace("{task_id}", "999999")
        .replace("{closure_id}", "999999")
        .replace("{enquiry_id}", "999999")
        .replace("{rating_id}", "999999")
        .replace("{step}", "confirm")
        .replace("{table}", "users")
        .replace("{code}", "none-such")
        .replace("{key}", "999999")
        .replace("{document_id}", "999999")
        .replace("{session_id}", "999999")
        .replace("{reference}", "PRJ-0000-0000")
    )
    if path.endswith("/role"):
        body = {"role": "EMPLOYEE"}
    return browser.call(method, address, json=None if method == "GET" else body).status_code


def test_every_route_has_a_stated_audience() -> None:
    """A new route fails here until someone decides who may use it."""
    assert ROUTES == PUBLIC | EVERYONE | CLIENT | STAFF | MANAGERS | ADMIN


def test_the_written_reference_is_current() -> None:
    import reference

    assert reference.TARGET.read_text(encoding="utf-8") == reference.text(), "Run: python -m tests.reference"


def test_visitors_reach_only_the_public_routes(world: World) -> None:
    visitor = world.visitor()
    for method, path in sorted(ROUTES - PUBLIC):
        assert try_route(visitor, method, path) == 401, path


@pytest.mark.parametrize(
    ("role", "allowed"),
    [
        ("CLIENT", CLIENT),
        ("EMPLOYEE", STAFF),
        ("PROJECT_MANAGER", STAFF | MANAGERS),
        ("ADMIN", STAFF | MANAGERS | ADMIN),
    ],
)
def test_each_role_reaches_only_its_own_routes(world: World, role: str, allowed: set[tuple[str, str]]) -> None:
    browser = world.person(role).signed_in()
    for method, path in sorted(ROUTES - PUBLIC - EVERYONE):
        code = try_route(browser, method, path)
        assert (code == 403) == ((method, path) not in allowed), (path, code)


def test_a_client_never_reaches_another_clients_records(world: World) -> None:
    one, two = world.person("CLIENT"), world.person("CLIENT")
    mine, theirs = world.project(one), world.project(two)
    service = world.sql("INSERT INTO services (code, name_en, name_fr) VALUES ('access', 'A', 'A') RETURNING id")
    request = "INSERT INTO service_requests (client_id, service_id, contact_name, contact_email, location, description) VALUES (%s, %s, 'N', 'n@corbel.example', 'L', 'D') RETURNING reference"
    my_request, their_request = (world.sql(request, p.profile_id, service) for p in (one, two))
    browser = one.signed_in()
    assert [p["reference"] for p in browser.get("/portal/projects").json()] == [mine]
    assert [r["reference"] for r in browser.get("/portal/requests").json()] == [my_request]
    assert browser.get(f"/portal/projects/{mine}").status_code == 200
    # The same answer as for a record that does not exist.
    for path, missing in (
        (f"/portal/projects/{theirs}", "/portal/projects/PRJ-1999-0001"),
        (f"/portal/requests/{their_request}", "/portal/requests/REQ-1999-0001"),
    ):
        refused, absent = browser.get(path), browser.get(missing)
        assert (refused.status_code, refused.json()) == (
            absent.status_code,
            absent.json(),
        ) and refused.status_code == 404


def test_a_client_sees_no_private_information_about_their_own_project(world: World) -> None:
    client, manager = world.person("CLIENT"), world.person("PROJECT_MANAGER")
    reference = world.project(client, manager)
    project = world.sql("SELECT id FROM projects WHERE reference = %s", reference)
    for name, visible in (("Pour the slab", True), ("Chase the late supplier", False)):
        world.sql(
            "INSERT INTO tasks (project_id, name, client_visible, assignee_id, blocked_reason) VALUES (%s, %s, %s, %s, 'Unpaid invoice')",
            project,
            name,
            visible,
            manager.profile_id,
        )
        world.sql(
            "INSERT INTO project_milestones (project_id, title, due_on, client_visible) VALUES (%s, %s, '2030-01-01', %s)",
            project,
            f"After: {name}",
            visible,
        )
    world.sql(
        "INSERT INTO internal_notes (author_id, project_id, body) VALUES (%s, %s, 'Difficult neighbour')",
        manager.user_id,
        project,
    )
    answer = client.signed_in().get(f"/portal/projects/{reference}")
    assert [t["name"] for t in answer.json()["tasks"]] == ["Pour the slab"]
    assert [m["title"] for m in answer.json()["milestones"]] == ["After: Pour the slab"]
    for private in ("supplier", "invoice", "neighbour", "budget", "500000", "assignee", manager.email):
        assert private not in answer.text


def test_staff_see_only_their_projects_and_managers_see_the_budget(world: World) -> None:
    manager, member, outsider = (
        world.person("PROJECT_MANAGER"),
        world.person("EMPLOYEE"),
        world.person("PROJECT_MANAGER"),
    )
    reference = world.project(world.person("CLIENT"), manager, member)
    seen = {
        name: person.signed_in().get(f"/projects/{reference}")
        for name, person in {
            "manager": manager,
            "member": member,
            "outsider": outsider,
            "admin": world.person("ADMIN"),
        }.items()
    }
    assert {name: r.status_code for name, r in seen.items()} == {
        "manager": 200,
        "member": 200,
        "outsider": 404,
        "admin": 200,
    }
    assert seen["manager"].json()["budget"] == seen["admin"].json()["budget"] == "500000.00"
    assert seen["member"].json()["budget"] is None
    assert "500000" not in seen["member"].text and seen["member"].json()["client"] is None
    assert outsider.signed_in().get("/projects").json()["total"] == 0


def test_a_manager_added_as_a_plain_member_does_not_see_the_budget(world: World) -> None:
    person = world.person("PROJECT_MANAGER")
    reference = world.project(member=person)
    browser = person.signed_in()
    assert "500000" not in browser.get(f"/projects/{reference}").text + browser.get("/projects").text
    assert browser.get(f"/projects/{reference}/costs").status_code == 404


def test_archived_projects_leave_the_portal(world: World) -> None:
    client = world.person("CLIENT")
    reference = world.project(client)
    world.sql("UPDATE projects SET archived_at = now() WHERE reference = %s", reference)
    assert client.signed_in().get(f"/portal/projects/{reference}").status_code == 404


def test_requests_from_other_sites_are_refused(world: World) -> None:
    browser = world.person("CLIENT").signed_in()
    for headers in ({"Origin": "https://evil.example"}, {"Origin": ""}, {"Origin": "null"}):
        assert error(browser.post("/auth/logout", headers=headers)) == "FOREIGN_REQUEST"
    del browser.http.headers["X-Corbel-Request"]
    assert error(browser.post("/auth/logout")) == "FOREIGN_REQUEST"
    assert browser.get("/auth/me").status_code == 200


def test_errors_share_one_format_and_reveal_nothing(world: World) -> None:
    visitor = world.visitor()
    assert error(visitor.get("/nothing-here")) == "NOT_FOUND"
    assert error(visitor.get("/auth/login")) == "METHOD_NOT_ALLOWED"
    assert error(visitor.call("POST", "/auth/login", content=b"{" * 10)) == "VALIDATION_FAILED"
    assert visitor.call("POST", "/auth/login", content=b"x" * 300_000).status_code == 413

    async def chunks():
        for _ in range(10):
            yield b"x" * 50_000

    assert visitor.call("POST", "/auth/login", content=chunks()).status_code == 413
    assert visitor.get("/health").headers["x-content-type-options"] == "nosniff"
