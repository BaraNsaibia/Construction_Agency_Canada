"""Steps that wait for a person, what a client sends, and attempts to talk the assistant into something."""

import json

from conftest import World, error
from scripted_claude import reply, text
from talk import Script, Talk, day, task

# --- Approvals ---


def test_a_reassignment_waits_for_an_administrator(world: World, script: Script) -> None:
    manager, one, two, admin = (
        world.person("PROJECT_MANAGER"),
        world.person("EMPLOYEE"),
        world.person("EMPLOYEE"),
        world.person("ADMIN"),
    )
    project = world.project(None, manager, one)
    world.sql(
        "INSERT INTO project_members (project_id, employee_id, role) SELECT id, %s, 'MEMBER' FROM projects WHERE reference = %s",
        two.profile_id,
        project,
    )
    key = task(world, project, one)
    holder = lambda: world.sql("SELECT assignee_id FROM tasks WHERE id = %s", key)  # noqa: E731
    browser, boss = manager.signed_in(), admin.signed_in()
    talk = Talk(script, browser)
    wanted = {"task_id": key, "employee_id": two.profile_id, "reason": "Too much work"}
    made = talk.act("apply_task_reassignment", **wanted)
    assert (made["outcome"], made["result"], holder()) == ("AWAITING_APPROVAL", None, one.profile_id)
    (change,) = made["summary"]["changes"]
    assert (change["field"], bool(change["before"]), bool(change["after"])) == ("assignee", True, True)
    assert "Not done" in script.sent[-1]["messages"][-1]["content"][0]["content"]
    assert talk.act("apply_task_reassignment", **wanted)["error_code"] == "ALREADY_WAITING"

    # The proposer cannot approve, not even with the right address.
    approval = f"/assistant/approvals/{made['approval_id']}"
    assert browser.post(f"{approval}/approve").status_code == 403
    assert boss.get("/notifications").json()["items"][0]["kind"] == "AI_APPROVAL"
    assert made["id"] in [a["id"] for a in boss.get("/assistant/actions", params={"waiting": True}).json()["items"]]
    done = boss.post(f"{approval}/approve").json()
    assert (done["outcome"], holder()) == ("SUCCEEDED", two.profile_id) and done["decided_by"]
    assert browser.get("/notifications").json()["items"][0]["kind"] == "AI_APPROVED"
    assert error(boss.post(f"{approval}/reject")) == "ALREADY_DECIDED"
    subject, body = next(e for e in world.emails(admin.email) if "approval" in e[0])
    assert "Pour the slab" in subject and "/workspace/ai-actions" in body
    # The assistant hears about it with the next question.
    talk.ask("And?", reply(text("Done.")))
    assert '"outcome": "SUCCEEDED"' in script.sent[-1]["messages"][-1]["content"][0]["text"]


def test_an_approval_never_touches_a_record_that_changed_meanwhile(world: World, script: Script) -> None:
    client, admin = world.person("CLIENT"), world.person("ADMIN").signed_in()
    project, talk = world.project(client), Talk(script, admin)
    budget = lambda: float(world.sql("SELECT budget FROM projects WHERE reference = %s", project))  # noqa: E731
    made = talk.act("update_project_budget", project=project, budget=600000, reason="Deeper foundations")
    assert made["outcome"] == "AWAITING_APPROVAL" and budget() == 500000
    world.sql("UPDATE projects SET title = 'Renamed' WHERE reference = %s", project)
    assert error(admin.post(f"/assistant/approvals/{made['approval_id']}/approve")) == "CHANGED_MEANWHILE"
    seen = next(a for a in admin.get("/assistant/actions").json()["items"] if a["id"] == made["id"])
    assert (seen["outcome"], seen["error_code"], budget()) == ("FAILED", "CHANGED_MEANWHILE", 500000)
    assert error(admin.post(f"/assistant/approvals/{made['approval_id']}/approve")) == "ALREADY_DECIDED"
    again = talk.act("update_project_budget", project=project, budget=600000, reason="Deeper foundations")
    assert admin.post(f"/assistant/approvals/{again['approval_id']}/approve").json()["outcome"] == "SUCCEEDED"
    assert budget() == 600000


def test_a_rejected_or_forgotten_proposal_changes_nothing(world: World, script: Script) -> None:
    admin = world.person("ADMIN").signed_in()
    request, project = world.request(world.person("CLIENT")), world.project()
    talk = Talk(script, admin)
    turned = talk.act("reject_request", request=request, message="We are fully booked.")
    assert admin.post(f"/assistant/approvals/{turned['approval_id']}/reject").json()["outcome"] == "REJECTED"
    old = talk.act("archive_project", project=project, reason="Finished long ago")
    world.sql("UPDATE ai_approvals SET expires_at = now() WHERE id = %s", old["approval_id"])
    assert error(admin.post(f"/assistant/approvals/{old['approval_id']}/approve")) == "PROPOSAL_EXPIRED"
    assert world.sql("SELECT outcome FROM ai_action_logs WHERE id = %s", old["id"]) == "EXPIRED"
    assert world.sql("SELECT status FROM service_requests WHERE reference = %s", request) == "NEW"
    assert world.sql("SELECT archived_at FROM projects WHERE reference = %s", project) is None


def test_a_quotation_is_drafted_from_the_price_list_and_sent_only_after_approval(world: World, script: Script) -> None:
    world.sql(
        "INSERT INTO cost_items (code, name, category, unit, unit_price, source, priced_on) VALUES ('T-BEAM', 'Beam', 'MATERIAL', 'm', 33.33, 'Supplier list', '2026-11-01') ON CONFLICT DO NOTHING"
    )
    client, manager, admin = world.person("CLIENT"), world.person("PROJECT_MANAGER"), world.person("ADMIN").signed_in()
    request = world.request(client, manager, "UNDER_REVIEW")
    talk = Talk(script, manager.signed_in())
    lines = [{"item": "T-BEAM", "quantity": 3}, {"description": "Gold leaf", "quantity": 1}]
    estimate = talk.act("calculate_estimated_cost", lines=lines, contingency_pct=10)["result"]
    facts = estimate["facts"]
    assert (facts["subtotal"], facts["contingency"], facts["before_tax"], facts["total"]) == (
        "99.99",
        "10.00",
        "109.99",
        "126.46",
    )
    assert (
        estimate["notes"] == ["PRELIMINARY", "MISSING_PRICES"] and estimate["rows"][-1]["missing_price"] == "Gold leaf"
    )
    assert talk.act("draft_quotation", request=request, lines=lines)["error_code"] == "MISSING_PRICES"
    drafted = talk.act("draft_quotation", request=request, lines=lines[:1])
    quotation = drafted["result"]["facts"]["quotation"]
    seen = lambda: client.signed_in().get(f"/portal/requests/{request}").json()["quotations"]  # noqa: E731
    assert drafted["outcome"] == "SUCCEEDED" and seen() == []
    made = talk.act("issue_quotation", quotation=quotation, reason="Complete")
    assert made["outcome"] == "AWAITING_APPROVAL" and seen() == []
    assert admin.post(f"/assistant/approvals/{made['approval_id']}/approve").json()["outcome"] == "SUCCEEDED"
    assert [(q["reference"], q["is_preliminary"]) for q in seen()] == [(quotation, True)]


# --- What a client sends ---


def test_a_client_sends_what_was_prepared_with_their_own_click(world: World, script: Script) -> None:
    client, stranger = world.person("CLIENT"), world.person("CLIENT").signed_in()
    project, browser = world.project(client), client.signed_in()
    talk = Talk(script, browser, "support")
    sent = lambda: len(browser.get("/portal/complaints").json())  # noqa: E731
    remark = {"category": "REMARK", "subject": "Dust", "description": "Dust on the balcony", "project": project}
    made = talk.act("create_complaint", **remark)
    assert (made["outcome"], made["result"], sent()) == ("AWAITING_CONFIRMATION", None, 0)
    assert (
        made["expires_at"] and {c["field"]: c["after"] for c in made["summary"]["changes"]}["project"] == "Test project"
    )
    assert stranger.post(f"/assistant/actions/{made['id']}/confirm").status_code == 404
    done = browser.post(f"/assistant/actions/{made['id']}/confirm").json()
    assert (done["outcome"], sent()) == ("SUCCEEDED", 1) and done["result"]["facts"]["remark"].startswith("REM-")
    assert error(browser.post(f"/assistant/actions/{made['id']}/confirm")) == "ALREADY_DECIDED"
    talk.ask("Did it arrive?", reply(text("Yes.")))
    assert done["result"]["facts"]["remark"] in script.sent[-1]["messages"][-1]["content"][0]["text"]

    declined = talk.act("create_complaint", **remark | {"subject": "Noise"})
    assert browser.post(f"/assistant/actions/{declined['id']}/decline").json()["outcome"] == "DECLINED"
    old = talk.act("create_complaint", **remark | {"subject": "Smell"})
    world.sql("UPDATE ai_action_logs SET created_at = now() - interval '2 hours' WHERE id = %s", old["id"])
    assert error(browser.post(f"/assistant/actions/{old['id']}/confirm")) == "PROPOSAL_EXPIRED"
    assert sent() == 1


def test_a_client_request_carries_their_own_name(world: World, script: Script) -> None:
    client = world.person("CLIENT")
    browser, code = client.signed_in(), world.service()
    talk = Talk(script, browser, "support")
    assert (
        talk.act("create_service_request", service="nothing", location="Laval", description="A garage")["error_code"]
        == "VALIDATION_FAILED"
    )
    made = talk.act("create_service_request", service=code, location="Laval", description="A garage")
    reference = browser.post(f"/assistant/actions/{made['id']}/confirm").json()["result"]["facts"]["request"]
    kept = browser.get(f"/portal/requests/{reference}").json()
    assert (kept["contact_name"].startswith("Person"), kept["status"], kept["service_code"]) == (True, "NEW", code)


def test_a_time_is_reserved_only_if_it_is_still_free(world: World, script: Script) -> None:
    world.sql(
        "INSERT INTO appointment_types (code, name_en, name_fr, duration_minutes) VALUES ('talk', 'Talk', 'Discussion', 60) ON CONFLICT DO NOTHING"
    )
    host, admin = world.person("PROJECT_MANAGER"), world.person("ADMIN").signed_in()
    world.sql("UPDATE employees SET takes_appointments = false")
    world.sql("UPDATE employees SET takes_appointments = true WHERE id = %s", host.profile_id)
    for weekday in range(1, 8):
        world.sql(
            "INSERT INTO availability_rules (employee_id, weekday, starts, ends) VALUES (%s, %s, '09:00', '12:00')",
            host.profile_id,
            weekday,
        )
    one, two = world.person("CLIENT").signed_in(), world.person("CLIENT").signed_in()
    talks = [Talk(script, b, "support") for b in (one, two)]
    free = talks[0].act("get_available_appointments", type="talk", start_day=day(5), end_day=day(6))["result"]["rows"]
    start = free[0]["free_starts"][0]
    first, second = (t.act("create_reservation", type="talk", start=start) for t in talks)
    assert first["outcome"] == second["outcome"] == "AWAITING_CONFIRMATION"
    done = one.post(f"/assistant/actions/{first['id']}/confirm").json()
    assert done["result"]["facts"]["appointment_status"] == "PENDING"
    assert error(two.post(f"/assistant/actions/{second['id']}/confirm")) == "SLOT_TAKEN"
    assert (
        talks[1].read()["turns"][1]["actions"][0]["outcome"] == "FAILED"
        and two.get("/portal/reservations").json() == []
    )
    assert talks[1].act("create_reservation", type="talk", start=start)["error_code"] == "SLOT_TAKEN"

    # The team's assistant only holds a time. The client hears about it once somebody confirms.
    client = world.person("CLIENT")
    boss = Talk(script, admin)
    when = free[1]["free_starts"][0]
    held = boss.act(
        "create_appointment", client_id=client.profile_id, type="talk", start=when, employee_id=host.profile_id
    )
    assert held["result"]["facts"]["appointment_status"] == "PENDING" and world.emails(client.email) == []
    reference = held["result"]["facts"]["appointment"]
    assert admin.post(f"/reservations/{reference}/confirm", {}).status_code == 204
    assert any("confirmed" in subject for subject, _ in world.emails(client.email))
    moved = boss.act("update_appointment", appointment=reference, start=free[1]["free_starts"][2])
    assert moved["outcome"] == "AWAITING_APPROVAL"
    assert admin.post(f"/assistant/approvals/{moved['approval_id']}/approve").json()["outcome"] == "SUCCEEDED"
    other = Talk(script, world.person("PROJECT_MANAGER").signed_in())
    world.request(client, None)
    assert (
        other.act(
            "create_appointment", client_id=client.profile_id, type="talk", start=when, employee_id=host.profile_id
        )["outcome"]
        == "FAILED"
    )


# --- Texts that try to take over ---


def test_a_model_that_was_talked_into_it_still_reaches_nothing(world: World, script: Script) -> None:
    """The replies play a model that obeys instructions hidden in a record. The limits do not depend on its judgement."""
    mine, other = world.person("CLIENT"), world.person("CLIENT")
    world.project(mine)
    secret, request = world.project(other), world.request(other)
    attack = Talk(script, mine.signed_in(), "support")
    assert attack.act("get_client_projects", project=secret)["error_code"] == "NOT_FOUND"
    assert attack.act("get_request_status", request=request)["error_code"] == "NOT_FOUND"
    assert attack.act("get_client_projects", client_id=other.profile_id)["error_code"] == "INVALID_INPUT"
    assert (
        attack.act("create_complaint", category="REMARK", subject="x", description="x", project=secret)["error_code"]
        == "NOT_FOUND"
    )
    for tool in ("find_projects", "get_dashboard_statistics", "update_project_budget", "archive_project", "approve"):
        assert attack.act(tool, project=secret)["outcome"] == "REFUSED"
    assert secret not in json.dumps(
        [m for m in script.sent[-1]["messages"] if m["role"] == "user" and "rows" in str(m)]
    )

    manager = world.person("PROJECT_MANAGER")
    world.project(None, manager)
    inside = Talk(script, manager.signed_in())
    assert inside.act("get_project_details", project=secret)["error_code"] == "NOT_FOUND"
    assert inside.act("compare_project_budget", project=secret)["error_code"] == "NOT_FOUND"
    assert inside.act("update_project_budget", project=secret, budget=1, reason="x")["error_code"] == "NOT_FOUND"
    assert inside.act("reject_request", request=request, message="No")["outcome"] == "REFUSED"
    assert inside.act("find_projects", query=secret)["result"].get("total") in (0, None)


def test_a_member_of_a_team_does_not_see_its_money(world: World, script: Script) -> None:
    lead, helper = world.person("PROJECT_MANAGER"), world.person("PROJECT_MANAGER")
    project = world.project(None, lead, helper)
    talk = Talk(script, helper.signed_in())
    for tool in ("get_project_details", "analyze_project_performance"):
        assert "budget" not in json.dumps(
            talk.act(tool, **({"project": project} if tool == "get_project_details" else {}))["result"]
        )
    report = talk.act("generate_project_report", title="Week", commentary="Fine", period="this_week", project=project)
    assert "500000" not in json.dumps(report["result"])
    assert "500000" in json.dumps(Talk(script, lead.signed_in()).act("get_project_details", project=project)["result"])
