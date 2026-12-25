"""The assistants: what each person's may do, how an answer comes about, and what is kept of it."""

import json
from typing import Any

import pytest
from conftest import World, error
from scripted_claude import reply, text, thinking, use
from talk import Script, Talk, day, task

from app.core.config import get_settings
from app.modules.assistant import actions, claude
from app.modules.assistant.agents import AGENTS, tools_for
from app.modules.assistant.models import AiMessage
from app.modules.assistant.toolkit import registry

# --- Who may do what ---


def test_each_role_has_its_own_assistants_and_tools(world: World, script: Script) -> None:
    has = {
        r: world.person(r).signed_in().get("/assistant").json()["agents"]
        for r in ("ADMIN", "PROJECT_MANAGER", "EMPLOYEE", "CLIENT")
    }
    assert has["CLIENT"] == ["support"] and has["EMPLOYEE"] == []
    assert has["PROJECT_MANAGER"] == ["assistant", "project", "scheduling", "estimation"]
    assert has["ADMIN"] == [*has["PROJECT_MANAGER"], "intelligence"]
    for_client = set(tools_for("support", "CLIENT"))
    for_manager = set(tools_for("assistant", "PROJECT_MANAGER"))
    for_admin = set(tools_for("assistant", "ADMIN"))
    assert for_client | for_admin == set(registry.tools), "a tool that nobody can use"
    assert not for_client & for_admin
    assert for_admin - for_manager == {
        "archive_project", "reject_request", "get_monthly_requests", "get_project_distribution",
        "analyze_client_activity", "generate_business_report",
    }  # fmt: skip
    # The names the brief asks for.
    assert {
        "get_project_details", "get_project_tasks", "get_overdue_tasks", "analyze_project_progress", "generate_project_report",
        "suggest_task_priorities", "suggest_task_reassignments", "create_service_request", "get_client_projects",
        "get_request_status", "create_complaint", "get_available_appointments", "create_reservation", "get_reservations",
        "check_availability", "suggest_schedule", "create_appointment", "update_appointment", "get_employee_availability",
        "calculate_estimated_cost", "generate_material_breakdown", "compare_project_budget", "generate_estimation_report",
        "get_dashboard_statistics", "analyze_client_activity", "analyze_project_performance", "generate_business_report",
        "get_monthly_requests", "get_project_distribution",
    } <= set(registry.tools)  # fmt: skip


def test_sensitive_steps_always_wait_for_a_person() -> None:
    risks = {name: tool.risk for name, tool in registry.tools.items()}
    assert {name for name, risk in risks.items() if risk == "APPROVAL"} == {
        "apply_task_reassignment", "archive_project", "update_appointment", "issue_quotation", "update_project_budget",
        "reject_request",
    }  # fmt: skip
    # Whatever a client sends waits for their own click.
    assert all(tool.preview for tool in tools_for("support", "CLIENT").values() if tool.risk != "READ")
    # No tool takes a client from the model in the portal, and none takes SQL.
    fields = {name for tool in tools_for("support", "CLIENT").values() for name in tool.input.model_fields}
    assert not {"client", "client_id", "user_id", "email"} & fields
    assert not any("sql" in name for tool in registry.tools.values() for name in (tool.name, *tool.input.model_fields))


def test_a_conversation_belongs_to_one_person(world: World, script: Script) -> None:
    talk = Talk(script, world.person("ADMIN").signed_in())
    talk.ask("Hello", reply(text("Hello.")))
    other, client = world.person("ADMIN").signed_in(), world.person("CLIENT").signed_in()
    for stranger in (other, client):
        assert stranger.get(f"/assistant/conversations/{talk.id}").status_code == 404
        assert stranger.post(f"/assistant/conversations/{talk.id}/messages", {"text": "Hi"}).status_code == 404
        assert talk.id not in [c["id"] for c in stranger.get("/assistant/conversations").json()]
    assert client.post("/assistant/conversations", {"agent": "assistant"}).status_code == 403
    assert (
        world.person("EMPLOYEE").signed_in().post("/assistant/conversations", {"agent": "project"}).status_code == 403
    )


# --- One answer ---


def test_an_answer_uses_real_records_and_is_kept(world: World, script: Script) -> None:
    manager = world.person("PROJECT_MANAGER")
    project = world.project(None, manager)
    late = task(world, project, deadline=day(-3))
    talk = Talk(script, manager.signed_in())
    before = thinking()
    happened = talk.ask(
        "What is late?", reply(before, use("get_overdue_tasks"), tokens=(900, 0, 40)), reply(text("One task is late."), tokens=(200, 900, 10))
    )  # fmt: skip
    assert [name for name, _ in happened if name != "text"] == ["step", "action", "done"]
    assert "".join(d["text"] for name, d in happened if name == "text") == "One task is late."
    (row,) = next(d for name, d in happened if name == "action")["result"]["rows"]
    assert (row["task_id"], row["days_late"], row["project"]) == (late, 3, project)

    first, second = script.sent
    assert first["model"] == "claude-opus-5-6" and first["fallbacks"] == "default" and first["cache_control"]
    assert first["system"] == second["system"] and first["tools"] == second["tools"]
    context, question = first["messages"][0]["content"]
    assert (
        question["text"] == "What is late?" and day(0)[:7] in context["text"] and "project manager" in context["text"]
    )
    # The turn comes back exactly as it was, followed by the result of its step.
    assert second["messages"][1]["content"][0] == before
    (result,) = second["messages"][2]["content"]
    assert result["type"] == "tool_result" and json.loads(result["content"])["rows"][0]["task_id"] == late

    kept = talk.read()
    assert (kept["title"], kept["busy"]) == ("What is late?", False)
    assert [(t["role"], t["text"], len(t["actions"])) for t in kept["turns"]] == [
        ("user", "What is late?", 0), ("assistant", "", 1), ("assistant", "One task is late.", 0),
    ]  # fmt: skip
    assert "<context>" not in json.dumps(kept) and "test-key" not in json.dumps(kept)
    spent = world.sql(
        "SELECT array_agg(ARRAY[input_tokens, cached_tokens, output_tokens] ORDER BY id) FROM ai_messages WHERE conversation_id = %s AND role = 'assistant'",
        talk.id,
    )
    assert spent == [[900, 0, 40], [1100, 900, 10]]


def test_without_a_key_it_says_so_and_makes_nothing_up(world: World) -> None:
    admin = world.person("ADMIN").signed_in()
    assert admin.get("/assistant").json()["configured"] is False
    key = admin.post("/assistant/conversations", {"agent": "assistant"}).json()["id"]
    refused = admin.post(f"/assistant/conversations/{key}/messages", {"text": "Hello"})
    assert (refused.status_code, error(refused)) == (503, "AI_NOT_CONFIGURED")
    assert admin.get(f"/assistant/conversations/{key}").json()["turns"] == []


@pytest.mark.parametrize(
    ("made", "problem"),
    [
        (401, "AI_ACCOUNT"), (529, "AI_BUSY"), (429, "AI_BUSY"), (500, "AI_UNAVAILABLE"), (400, "AI_UNAVAILABLE"),
        (reply(text("I would rather"), stop="refusal"), "AI_DECLINED"),
        (reply(use("generate_project_report", title="Half", commentary="cut", period="today"), stop="max_tokens"), "AI_TOO_LONG"),
        (reply(use("generate_project_report", title="Half", commentary="cut", period="today"), stop="refusal"), "AI_DECLINED"),
        (reply(use("generate_project_report", title="Half", commentary="cut", period="today"), stop="schema_enforcement_failed"), "AI_UNAVAILABLE"),
    ],
)  # fmt: skip
def test_a_broken_answer_is_named_and_carries_out_nothing(
    world: World, script: Script, made: Any, problem: str
) -> None:
    talk = Talk(script, world.person("ADMIN").signed_in())
    happened = talk.ask("Report, please", made)
    assert happened[-1] == ("done", {"problem": problem})
    assert not any(name in ("step", "action") for name, _ in happened)
    assert talk.read()["turns"][-1]["problem"] == problem
    assert world.sql("SELECT count(*) FROM ai_action_logs WHERE conversation_id = %s", talk.id) == 0
    # The conversation goes on, and the broken answer is not sent back.
    assert talk.ask("Again", reply(text("Here.")))[-1] == ("done", {"problem": None})
    assert [m["role"] for m in script.sent[-1]["messages"]] == ["user", "user"]


def test_a_failed_step_is_reported_as_failed(world: World, script: Script, monkeypatch: pytest.MonkeyPatch) -> None:
    talk = Talk(script, world.person("ADMIN").signed_in())
    missing = talk.act("get_project_details", project="PRJ-1999-0001")
    assert (missing["outcome"], missing["error_code"], missing["result"]) == ("FAILED", "NOT_FOUND", None)
    wrong = talk.act("get_project_details", project="'; DROP TABLE projects; --")
    assert (wrong["outcome"], wrong["error_code"]) == ("FAILED", "INVALID_INPUT") and "DROP" not in wrong["error"]
    assert talk.act("run_sql", query="SELECT * FROM users")["outcome"] == "REFUSED"
    from app.modules.assistant.tools import business

    async def broken(*_: Any) -> None:
        raise RuntimeError("password=hunter2")

    monkeypatch.setattr(business.analytics, "counts", broken)
    failed = talk.act("get_dashboard_statistics")
    assert (failed["outcome"], failed["error_code"]) == ("FAILED", "SERVER_ERROR") and "hunter2" not in json.dumps(
        failed
    )
    told = script.sent[-1]["messages"][-1]["content"][0]
    assert told["is_error"] is True and "Nothing was saved" in told["content"]


def test_endless_steps_come_to_an_end(world: World, script: Script) -> None:
    talk = Talk(script, world.person("ADMIN").signed_in())
    happened = talk.ask("Go", *(reply(use("get_overdue_tasks")) for _ in range(12)))
    assert happened[-1] == ("done", {"problem": "AI_TOO_LONG"})


def test_a_step_that_was_cut_off_gets_a_result_before_the_talk_goes_on(world: World, script: Script) -> None:
    talk = Talk(script, world.person("ADMIN").signed_in())
    step = use("get_overdue_tasks")
    world.sql("INSERT INTO ai_messages (conversation_id, role, content) VALUES (%s, 'user', %s), (%s, 'assistant', %s)",
              talk.id, json.dumps([text("<context/>"), text("Hi")]), talk.id, json.dumps([step]))  # fmt: skip
    talk.ask("And now?", reply(text("Fine.")))
    _, asked, repaired, question = script.sent[-1]["messages"]
    assert asked["content"] == [step]
    assert repaired["content"][0]["tool_use_id"] == step["id"] and repaired["content"][0]["is_error"]
    assert question["content"][1]["text"] == "And now?"


def test_what_another_model_continued_goes_back_without_the_first_ones_thoughts() -> None:
    boundary = {"type": "fallback", "from": {"model": "a"}, "to": {"model": "b"}}
    content = [thinking(), text("So far"), use("x"), boundary, thinking(), use("y")]
    row = AiMessage(role="assistant", content=content, problem=None)
    sent = claude.history([row])
    assert [b["type"] for b in sent[0]["content"]] == ["text", "fallback", "thinking", "tool_use"]


# --- Limits ---


def test_limits(world: World, script: Script, monkeypatch: pytest.MonkeyPatch) -> None:
    admin = world.person("ADMIN").signed_in()
    talk = Talk(script, admin)
    path = f"/assistant/conversations/{talk.id}/messages"
    ask = lambda: admin.post(path, {"text": "Hi"})  # noqa: E731
    world.sql("UPDATE ai_conversations SET busy_until = now() + interval '1 minute' WHERE id = %s", talk.id)
    assert error(ask()) == "AI_ANSWERING"
    world.sql("UPDATE ai_conversations SET busy_until = now() - interval '1 minute' WHERE id = %s", talk.id)
    talk.ask("Hi", reply(text("Hi."), tokens=(300, 5000, 50)))
    monkeypatch.setattr(get_settings(), "assistant_daily_tokens", 350)
    assert error(ask()) == "AI_LIMIT"
    monkeypatch.setattr(get_settings(), "assistant_daily_tokens", 351)
    talk.ask("Hi", reply(text("Hi."), tokens=(0, 0, 0)))
    monkeypatch.setattr(get_settings(), "assistant_daily_tokens_all", 350)
    assert error(ask()) == "AI_LIMIT"
    monkeypatch.undo()
    monkeypatch.setattr(get_settings(), "anthropic_api_key", "test")
    world.sql(
        "UPDATE ai_messages SET input_tokens = 150000, cached_tokens = 150000 WHERE conversation_id = %s AND role = 'assistant'",
        talk.id,
    )
    assert error(ask()) == "AI_CONVERSATION_FULL"
    codes = [error(ask()) for _ in range(30)]
    assert codes[-1] == "TOO_MANY_ATTEMPTS"


# --- Reports and the log ---


def test_reports_keep_our_figures_and_stay_inside(world: World, script: Script) -> None:
    manager, stranger = world.person("PROJECT_MANAGER"), world.person("PROJECT_MANAGER").signed_in()
    client = world.person("CLIENT")
    project = world.project(client, manager)
    task(world, project, deadline=day(-2))
    browser = manager.signed_in()
    made = Talk(script, browser).act(
        "generate_project_report",
        title="This week",
        commentary="**99 tasks are late.**",
        period="this_week",
        project=project,
    )
    key = made["result"]["facts"]["report_id"]
    report = browser.get(f"/assistant/reports/{key}").json()
    # The model wrote 99. The figures next to its words come from the records.
    assert report["facts"]["overdue_tasks"] == 1 and report["commentary"] == "**99 tasks are late.**"
    assert (report["project_reference"], report["notes"]) == (project, ["INTERNAL"])
    assert "problems" in [s["name"] for s in report["sections"]]
    assert [r["id"] for r in browser.get("/assistant/reports").json()["items"]] == [key]
    assert stranger.get(f"/assistant/reports/{key}").status_code == 404
    assert client.signed_in().get(f"/assistant/reports/{key}").status_code == 403
    admin = world.person("ADMIN").signed_in()
    assert admin.get(f"/assistant/reports/{key}").status_code == 200
    whole = Talk(script, admin, "intelligence").act(
        "generate_business_report", title="December", commentary="Quiet", period="this_month"
    )
    assert whole["result"]["facts"]["projects"] == admin.get("/projects", params={"page_size": 1}).json()["total"]


def test_the_log_shows_everything_to_administrators_and_their_own_to_managers(world: World, script: Script) -> None:
    manager, admin = world.person("PROJECT_MANAGER").signed_in(), world.person("ADMIN").signed_in()
    theirs = Talk(script, manager).act("get_overdue_tasks")["id"]
    ours = Talk(script, admin).act("get_overdue_tasks")["id"]
    ids = lambda b: {a["id"] for a in b.get("/assistant/actions", params={"page_size": 100}).json()["items"]}  # noqa: E731
    assert ids(manager) == {theirs} and {theirs, ours} <= ids(admin)


def test_the_hourly_job_closes_what_nobody_decided(world: World, script: Script) -> None:
    from app.core.db import get_sessionmaker

    talk = Talk(script, world.person("ADMIN").signed_in())
    made = talk.act("archive_project", project=world.project(), reason="Old")
    world.sql("UPDATE ai_approvals SET expires_at = now() - interval '1 minute' WHERE id = %s", made["approval_id"])

    async def tidy() -> None:
        async with get_sessionmaker().begin() as db:
            await actions.expire(db)

    world.loop.run_until_complete(tidy())
    assert talk.read()["turns"][1]["actions"][0]["outcome"] == "EXPIRED"


def test_the_seven_questions_of_the_brief(world: World, script: Script) -> None:
    admin, client = world.person("ADMIN").signed_in(), world.person("CLIENT")
    worker = world.person("EMPLOYEE")
    project = world.project(client, None, worker)
    world.sql(
        "UPDATE projects SET start_date = %s, deadline = %s, progress_pct = 20, budget = 1000 WHERE reference = %s",
        day(-90),
        day(10),
        project,
    )
    due = task(world, project, worker, deadline=day(2), estimated_hours=60)
    world.sql(
        "INSERT INTO cost_entries (project_id, category, description, amount, incurred_on, recorded_by) SELECT id, 'MATERIAL', 'Steel', 1500, now()::date, %s FROM projects WHERE reference = %s",
        client.user_id,
        project,
    )
    world.request(client)
    talk = Talk(script, admin)
    rows = lambda tool, **x: talk.act(tool, **x)["result"].get("rows", [])  # noqa: E731
    assert any(
        r["project"] == project and "BEHIND_CALENDAR" in r["delay_reasons"]
        for r in rows("analyze_project_performance", only_delayed=True)
    )
    assert due in [r["task_id"] for r in rows("get_project_tasks", due_from=day(0), due_to=day(4), project=project)]
    counted = talk.act("get_dashboard_statistics")["result"]["facts"]["pending_requests"]
    assert (
        counted == admin.get("/requests", params={"status": ["NEW", "UNDER_REVIEW", "INFO_REQUESTED"]}).json()["total"]
    )
    assert talk.act("analyze_project_progress", project=project)["result"]["facts"]["progress_pct"] == "20.00"
    assert (
        float(next(r for r in rows("get_employee_availability") if r["employee_id"] == worker.profile_id)["load_pct"])
        > 0
    )
    assert (
        talk.act("generate_project_report", title="Week", commentary="x", period="this_week")["outcome"] == "SUCCEEDED"
    )
    over = next(r for r in rows("compare_project_budget", only_over_budget=True) if r["project"] == project)
    assert (over["budget_state"], over["spent_pct"]) == ("OVER", "150.0")


def test_prompts_and_tools_stay_the_same_from_one_question_to_the_next() -> None:
    """Otherwise nothing could be read from the cache, and every question would cost several times as much."""
    from app.modules.assistant.agents import definitions

    for key, agent in AGENTS.items():
        for role in agent.roles:
            assert json.dumps(definitions(key, role)) == json.dumps(definitions(key, role))
        assert "{" not in agent.prompt, "something was not filled in"
