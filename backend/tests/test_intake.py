"""Requests, quotations and clients as the team works on them."""

from conftest import PASSWORD, World, error

QUOTE = {
    "is_preliminary": False,
    "valid_until": "2090-01-31",
    "notes": "Valid for the plans of May.",
    "lines": [
        {"description": "Formwork", "quantity": "12.5", "unit": "m²", "unit_price": "80.10"},
        {"description": "Concrete", "quantity": "3", "unit": "m³", "unit_price": "215.00"},
    ],
}
PROJECT = {"title": "Garage in Laval", "category": "house", "location": "Laval"}


def test_the_list_is_searched_filtered_sorted_and_limited_to_what_a_manager_runs(world: World) -> None:
    manager, admin = world.person("PROJECT_MANAGER"), world.person("ADMIN").signed_in()
    mine = world.request(world.person("CLIENT"), manager)
    other = world.request(world.person("CLIENT"), status="UNDER_REVIEW")
    team = manager.signed_in()
    assert [r["reference"] for r in team.get("/requests").json()["items"]] == [mine]
    assert team.get(f"/requests/{other}").status_code == 404
    found = admin.get("/requests", params={"q": other.lower(), "status": ["UNDER_REVIEW", "NEW"]}).json()
    assert [r["reference"] for r in found["items"]] == [other]
    assert admin.get("/requests", params={"q": mine, "status": "APPROVED"}).json()["total"] == 0
    assert admin.get("/requests", params={"q": "100%"}).json()["total"] == 0
    first, second = (
        [r["created_at"] for r in admin.get("/requests", params={"sort": s, "page_size": 100}).json()["items"]]
        for s in ("created_at", "-created_at")
    )
    assert first == sorted(first) and second == sorted(second, reverse=True)
    assert error(admin.get("/requests", params={"sort": "password"})) == "VALIDATION_FAILED"
    assert mine not in [
        r["reference"] for r in admin.get("/requests", params={"unassigned": True, "page_size": 100}).json()["items"]
    ]


def test_a_request_becomes_a_project_step_by_step(world: World) -> None:
    client, manager = world.person("CLIENT"), world.person("PROJECT_MANAGER")
    admin, reader = world.person("ADMIN").signed_in(), client.signed_in()
    reference = world.request(client)
    detail = lambda: admin.get(f"/requests/{reference}").json()  # noqa: E731
    assert "convert" not in detail()["actions"]
    assert error(admin.post(f"/requests/{reference}/convert", PROJECT | {"version": 1})) == "STATUS_REFUSED"
    assert admin.post(f"/requests/{reference}/assign", {"employee_id": manager.profile_id}).status_code == 204
    assert manager.signed_in().get("/notifications").json()["items"][0]["kind"] == "REQUEST_ASSIGNED"
    # The assignment moved the version on, so a decision made from the older page is refused.
    assert error(admin.post(f"/requests/{reference}/approve", {"version": 1})) == "CHANGED_MEANWHILE"
    done = admin.post(f"/requests/{reference}/approve", {"version": detail()["version"], "message": "Welcome."})
    assert done.status_code == 204
    data = PROJECT | {"budget": "85000", "manager_id": manager.profile_id, "version": detail()["version"]}
    project = admin.post(f"/requests/{reference}/convert", data)
    assert project.status_code == 201
    made = project.json()["reference"]
    after = detail()
    assert (after["status"], after["project_reference"], after["actions"]) == ("CONVERTED", made, [])
    assert [s["status"] for s in after["history"]] == ["NEW", "APPROVED", "CONVERTED"]
    assert after["history"][-1]["changed_by"]
    assert error(admin.post(f"/requests/{reference}/convert", data)) == "STATUS_REFUSED"
    assert manager.signed_in().get(f"/projects/{made}").json()["can_manage"] is True
    assert reader.get(f"/portal/projects/{made}").json()["title"] == "Garage in Laval"
    assert reader.get(f"/portal/requests/{reference}").json()["project_reference"] == made
    assert "85000" not in reader.get(f"/portal/projects/{made}").text
    subjects = [subject for subject, _ in world.emails(client.email)]
    assert any("approved" in s for s in subjects) and any("project is open" in s for s in subjects)


def test_two_people_cannot_convert_one_request_twice(world: World) -> None:
    one, two = world.person("ADMIN").signed_in(), world.person("ADMIN").signed_in()
    reference = world.request(world.person("CLIENT"), status="APPROVED")
    path, data = f"/requests/{reference}/convert", PROJECT | {"version": 1}
    answers = world.together((one, path, data), (two, path, data))
    assert sorted(a.status_code for a in answers) == [201, 409]


def test_only_an_administrator_decides_and_a_refusal_needs_a_reason(world: World) -> None:
    client, manager = world.person("CLIENT"), world.person("PROJECT_MANAGER")
    reference, team, admin = world.request(client, manager), manager.signed_in(), world.person("ADMIN").signed_in()
    assert set(team.get(f"/requests/{reference}").json()["actions"]) == {"review", "ask", "quote"}
    for step in ("approve", "reject"):
        assert team.post(f"/requests/{reference}/{step}", {"version": 1, "message": "No"}).status_code == 403
    assert error(admin.post(f"/requests/{reference}/reject", {"version": 1})) == "VALIDATION_FAILED"
    assert admin.post(f"/requests/{reference}/reject", {"version": 1, "message": "Too far away."}).status_code == 204
    assert client.signed_in().get(f"/portal/requests/{reference}").json()["history"][-1]["message"] == "Too far away."
    assert error(admin.post(f"/requests/{reference}/approve", {"version": 2})) == "STATUS_REFUSED"


def test_work_is_only_given_to_people_who_can_do_it(world: World) -> None:
    admin, reference = world.person("ADMIN").signed_in(), world.request()
    gone = world.person("PROJECT_MANAGER")
    world.sql("UPDATE users SET is_active = false WHERE id = %s", gone.user_id)
    for person in (world.person("EMPLOYEE"), gone):
        answer = admin.post(f"/requests/{reference}/assign", {"employee_id": person.profile_id})
        assert error(answer) == "VALIDATION_FAILED"


def test_a_visitors_project_waits_for_their_account(world: World) -> None:
    admin, visitor = world.person("ADMIN").signed_in(), world.visitor()
    email = "waiting@corbel.example"
    form = {"contact_name": "Lea Roy", "service": world.service(), "location": "Laval", "description": "A garage", "contact_email": email, "language": "en"}  # fmt: skip
    reference = visitor.post("/public/requests", form).json()["reference"]
    assert admin.post(f"/requests/{reference}/approve", {"version": 1}).status_code == 204
    made = admin.post(f"/requests/{reference}/convert", PROJECT | {"version": 2}).json()["reference"]
    assert admin.get(f"/projects/{made}").json()["client"] is None
    assert visitor.post("/auth/register", {"full_name": "Lea Roy", "email": email, "password": PASSWORD}).is_success
    assert visitor.post("/auth/verify-email", {"token": world.link(email), "password": PASSWORD}).status_code == 204
    assert [p["reference"] for p in visitor.get("/portal/projects").json()] == [made]


def test_a_quotation_is_drafted_issued_and_accepted(world: World) -> None:
    client, manager = world.person("CLIENT"), world.person("PROJECT_MANAGER")
    reference = world.request(client, manager)
    team, admin, reader = manager.signed_in(), world.person("ADMIN").signed_in(), client.signed_in()
    quote = team.post(f"/requests/{reference}/quotations", QUOTE).json()["reference"]
    draft = team.get(f"/quotations/{quote}").json()
    # 12.5 at 80.10 and 3 at 215.00, plus 14.975 % rounded once.
    assert (draft["subtotal"], draft["tax"], draft["total"]) == ("1646.25", "246.53", "1892.78")
    assert (draft["can_edit"], draft["can_issue"]) == (True, False)
    assert reader.get(f"/portal/requests/{reference}").json()["quotations"] == []
    assert error(reader.post(f"/portal/quotations/{quote}/accept")) == "NOT_FOUND"
    assert team.post(f"/quotations/{quote}/issue?version=1").status_code == 403
    changed = QUOTE | {"lines": QUOTE["lines"][:1], "version": draft["version"]}  # type: ignore[index]
    assert team.patch(f"/quotations/{quote}", changed).status_code == 204
    # Only the lines changed, and still the administrator is told that the page is out of date.
    assert error(admin.post(f"/quotations/{quote}/issue?version={draft['version']}")) == "CHANGED_MEANWHILE"
    version = team.get(f"/quotations/{quote}").json()["version"]
    assert admin.post(f"/quotations/{quote}/issue?version={version}").status_code == 204
    assert error(team.patch(f"/quotations/{quote}", changed | {"version": version + 1})) == "QUOTATION_ISSUED"
    assert error(team.delete(f"/quotations/{quote}?version={version + 1}")) == "QUOTATION_ISSUED"
    (seen,) = reader.get(f"/portal/requests/{reference}").json()["quotations"]
    assert (seen["total"], seen["can_answer"], len(seen["lines"])) == ("1151.19", True, 1)
    assert world.person("CLIENT").signed_in().post(f"/portal/quotations/{quote}/accept").status_code == 404
    assert reader.post(f"/portal/quotations/{quote}/accept").status_code == 204
    assert error(reader.post(f"/portal/quotations/{quote}/decline")) == "QUOTATION_CLOSED"
    assert team.get("/notifications").json()["items"][0]["kind"] == "QUOTATION_ACCEPTED"


def test_a_preliminary_or_expired_quotation_cannot_be_accepted(world: World) -> None:
    client, admin = world.person("CLIENT"), world.person("ADMIN").signed_in()
    reference, reader = world.request(client), client.signed_in()
    rough, late = (
        admin.post(f"/requests/{reference}/quotations", QUOTE | {"is_preliminary": p}).json()["reference"]
        for p in (True, False)
    )
    for quote in (rough, late):
        assert admin.post(f"/quotations/{quote}/issue?version=1").status_code == 204
    world.sql("UPDATE quotations SET valid_until = '2020-01-01' WHERE reference = %s", late)
    for quote in (rough, late):
        assert error(reader.post(f"/portal/quotations/{quote}/accept")) == "QUOTATION_CLOSED"
    world.run_jobs()


def test_an_empty_dated_or_unreadable_quotation_is_not_issued(world: World) -> None:
    admin = world.person("ADMIN").signed_in()
    for client, changes, code in (
        (world.person("CLIENT"), {"lines": []}, "VALIDATION_FAILED"),
        (world.person("CLIENT"), {"valid_until": "2020-01-01"}, "VALIDATION_FAILED"),
        (None, {}, "NO_CLIENT_ACCOUNT"),
    ):
        quote = admin.post(f"/requests/{world.request(client)}/quotations", QUOTE | changes).json()["reference"]
        assert error(admin.post(f"/quotations/{quote}/issue?version=1")) == code


def test_internal_notes_stay_inside(world: World) -> None:
    client, manager = world.person("CLIENT"), world.person("PROJECT_MANAGER")
    reference, team, reader = world.request(client, manager), manager.signed_in(), client.signed_in()
    assert team.post(f"/requests/{reference}/notes", {"body": "Slow payer"}).status_code == 204
    assert [n["body"] for n in team.get(f"/requests/{reference}/notes").json()] == ["Slow payer"]
    assert reader.get(f"/requests/{reference}/notes").status_code == 403
    assert world.person("PROJECT_MANAGER").signed_in().get(f"/requests/{reference}/notes").status_code == 404
    pages = [reader.get(p).text for p in (f"/portal/requests/{reference}", f"/portal/requests/{reference}/messages", "/portal/messages", "/notifications")]  # fmt: skip
    assert "Slow payer" not in "".join(pages) + str(world.emails(client.email))


def test_the_client_directory_follows_the_work(world: World) -> None:
    client, manager = world.person("CLIENT"), world.person("PROJECT_MANAGER")
    admin, team = world.person("ADMIN").signed_in(), manager.signed_in()
    hidden = world.project(client)
    assert team.get("/clients").json()["total"] == 0
    assert team.get(f"/clients/{client.profile_id}").status_code == 404
    shown = world.project(client, manager)
    seen = team.get(f"/clients/{client.profile_id}").json()
    assert [p["reference"] for p in seen["projects"]] == [shown] and not seen["can_edit"]
    everything = admin.get(f"/clients/{client.profile_id}").json()
    assert {p["reference"] for p in everything["projects"]} == {shown, hidden}
    assert "password" not in str(everything)
    values = {"name": "Ana Roy", "company_name": "Roy inc.", "phone": "514-555-0100", "address": "1 rue X", "language": "fr"}  # fmt: skip
    assert team.patch(f"/clients/{client.profile_id}", values).status_code == 403
    assert admin.patch(f"/clients/{client.profile_id}", values).status_code == 204
    found = admin.get("/clients", params={"q": "roy INC", "work": "projects"}).json()["items"]
    assert [(c["id"], c["active_projects"]) for c in found] == [(client.profile_id, 2)]
    assert client.signed_in().get("/auth/me").json()["language"] == "fr"
