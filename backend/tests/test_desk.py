"""What waits for the team, and the search over everything. Both must show exactly what the lists behind them show."""

import pytest
from conftest import Person, World


def _waits(world: World, client: Person, project: str) -> None:
    world.sql("INSERT INTO complaints (client_id, project_id, category, subject, description) VALUES (%s, (SELECT id FROM projects WHERE reference = %s), 'REMARK', 'Loose stair rail', 'It moves.')", client.profile_id, project)  # fmt: skip
    world.sql("INSERT INTO tasks (project_id, name, status, deadline) SELECT id, 'Rail check', 'UNDER_REVIEW', '2020-01-01' FROM projects WHERE reference = %s", project)  # fmt: skip


@pytest.mark.parametrize("role", ["ADMIN", "PROJECT_MANAGER", "EMPLOYEE"])
def test_the_desk_counts_what_the_lists_show(world: World, role: str) -> None:
    person, client = world.person(role), world.person("CLIENT")
    browser = person.signed_in()
    project = world.project(client, manager=person if role == "PROJECT_MANAGER" else None, member=person if role == "EMPLOYEE" else None)  # fmt: skip
    _waits(world, client, project)
    world.request(client, person if role == "PROJECT_MANAGER" else None)
    world.visitor().post("/public/contact", {"name": "Zoe", "email": "zoe@corbel.example", "message": "Do you build saunas?"})  # fmt: skip
    seen = browser.get("/desk").json()
    total = lambda path, **params: browser.get(path, params=params).json()["total"]  # noqa: E731
    assert seen["complaints"]["total"] == total("/complaints", status="NEW")
    assert seen["reservations"]["total"] == total("/reservations", waiting=True)
    assert seen["late_tasks"] == total("/tasks", late=True) >= 1
    if role == "EMPLOYEE":
        assert seen["requests"] is seen["reviews"] is None
    else:
        assert seen["requests"]["total"] == total("/requests", status="NEW") >= 1
        assert seen["reviews"]["total"] == total("/tasks", status="UNDER_REVIEW") >= 1
        ages = [r["created_at"] for r in seen["requests"]["items"]]
        assert ages == sorted(ages) and len(ages) <= 6
    if role == "ADMIN":
        assert seen["enquiries"]["total"] == total("/enquiries", handled=False) >= 1
        assert seen["ratings"]["total"] == total("/ratings", state="waiting")
        assert seen["unassigned"] == total("/requests", unassigned=True, status=["NEW", "UNDER_REVIEW", "INFO_REQUESTED"])  # fmt: skip
        assert seen["approvals"] == total("/assistant/actions", waiting=True)
    else:
        assert seen["enquiries"] is seen["ratings"] is seen["unassigned"] is seen["approvals"] is None


def test_search_finds_every_kind_and_only_what_one_may_open(world: World) -> None:
    client, stranger, member = world.person("CLIENT"), world.person("CLIENT"), world.person("EMPLOYEE")
    project, other = world.project(client, member=member), world.project(stranger)
    _waits(world, client, project)
    reference = world.request(client)
    find = lambda who, q: {(h["kind"], h["key"]) for h in who.get("/search", params={"q": q}).json()}  # noqa: E731
    admin, site = world.person("ADMIN").signed_in(), member.signed_in()
    assert ("project", project) in find(admin, project) and ("project", other) in find(admin, other)
    assert ("request", reference) in find(admin, reference)
    assert {kind for kind, _ in find(admin, "rail")} >= {"task", "complaint"}
    # A site employee finds the work of their own projects, and neither clients nor requests.
    assert ("project", project) in find(site, project)
    assert find(site, other) == find(site, reference) == set()
    name = world.sql("SELECT full_name FROM users WHERE id = %s", client.user_id)
    assert not {kind for kind, _ in find(site, name)} & {"client", "request", "quotation", "employee"}
    assert ("client", str(client.profile_id)) in find(admin, name)
    # One letter would match nearly everything, and a percent sign means itself.
    assert find(admin, "r") == find(admin, " ") == find(admin, "%%%") == set()
