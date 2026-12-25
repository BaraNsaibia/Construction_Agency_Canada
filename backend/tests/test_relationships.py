"""Rules the database keeps by itself, whatever the application does."""

from typing import Any

import psycopg
import pytest
from psycopg.errors import (
    CheckViolation,
    ExclusionViolation,
    ForeignKeyViolation,
    InsufficientPrivilege,
    UniqueViolation,
)


class Records:
    def __init__(self, c: psycopg.Connection):
        self.c, self.n = c, 0

    def add(self, table: str, **values: Any) -> int:
        names, marks = ", ".join(values), ", ".join(["%s"] * len(values))
        return self.c.execute(
            f"INSERT INTO {table} ({names}) VALUES ({marks}) RETURNING id", list(values.values())
        ).fetchone()[0]

    def user(self, role: int) -> int:
        self.n += 1
        return self.add("users", role_id=role, email=f"rule{self.n}@corbel.example", full_name="Someone")

    def client(self) -> int:
        return self.add("clients", user_id=self.user(4))

    def employee(self) -> int:
        return self.add("employees", user_id=self.user(3), job_title="Builder")

    def project(self, client: int | None = None) -> int:
        return self.add("projects", title="P", category="house", location="L", client_id=client)

    def task(self, project: int, **values: Any) -> int:
        return self.add("tasks", project_id=project, name="T", **values)

    def refuses(self, reason: type[Exception], work: Any) -> None:
        with pytest.raises(reason), self.c.transaction():
            work()


@pytest.fixture
def db(owner: psycopg.Connection) -> Records:
    return Records(owner)


def test_client_and_staff_records_never_mix(db: Records) -> None:
    client, staff = db.user(4), db.user(3)
    db.refuses(CheckViolation, lambda: db.add("employees", user_id=client, job_title="X"))
    db.refuses(CheckViolation, lambda: db.add("clients", user_id=staff))
    db.refuses(CheckViolation, lambda: db.c.execute("UPDATE users SET role_id = 1 WHERE id = %s", [client]))
    db.c.execute("UPDATE users SET role_id = 2 WHERE id = %s", [staff])


def test_email_addresses_are_unique_whatever_the_case(db: Records) -> None:
    db.add("users", role_id=4, email="Same@corbel.example", full_name="A")
    db.refuses(UniqueViolation, lambda: db.add("users", role_id=4, email="same@CORBEL.example", full_name="B"))


def test_a_password_can_only_be_stored_as_a_hash(db: Records) -> None:
    db.refuses(
        CheckViolation,
        lambda: db.add("users", role_id=4, email="p@corbel.example", full_name="A", password_hash="plain"),
    )


def test_only_the_projects_owner_can_rate_it_and_only_once(db: Records) -> None:
    mine, other = db.client(), db.client()
    project = db.project(mine)
    rating = {"project_id": project, "stars": 5, "language": "en"}
    db.refuses(ForeignKeyViolation, lambda: db.add("project_ratings", client_id=other, **rating))
    for bad in ({"stars": 0}, {"stars": 6}, {"may_publish": True}, {"published_at": "2026-01-01"}):
        db.refuses(CheckViolation, lambda bad=bad: db.add("project_ratings", client_id=mine, **(rating | bad)))
    db.add("project_ratings", client_id=mine, **rating)
    db.refuses(UniqueViolation, lambda: db.add("project_ratings", client_id=mine, **rating))


def test_complaints_and_appointments_stay_with_the_projects_owner(db: Records) -> None:
    mine, other = db.client(), db.client()
    project = db.project(mine)
    complaint = {"project_id": project, "category": "REMARK", "subject": "S", "description": "D"}
    db.add("complaints", client_id=mine, **complaint)
    db.refuses(ForeignKeyViolation, lambda: db.add("complaints", client_id=other, **complaint))
    kind = db.add("appointment_types", code="visit", name_en="V", name_fr="V", duration_minutes=60)
    booking = {
        "appointment_type_id": kind,
        "host_employee_id": db.employee(),
        "project_id": project,
        "during": "[2030-01-07 14:00Z,2030-01-07 15:00Z)",
    }
    db.refuses(ForeignKeyViolation, lambda: db.add("reservations", client_id=other, **booking))
    db.add("reservations", client_id=mine, **booking)


def test_appointments_cannot_overlap(db: Records) -> None:
    kind = db.add("appointment_types", code="visit", name_en="V", name_fr="V", duration_minutes=60)
    host, client = db.employee(), db.client()

    def book(host: int, client: int, hours: str, status: str = "PENDING") -> int:
        first, last = hours.split("-")
        return db.add(
            "reservations",
            appointment_type_id=kind,
            host_employee_id=host,
            client_id=client,
            status=status,
            during=f"[2030-01-07 {first}Z,2030-01-07 {last}Z)",
        )

    first = book(host, client, "14:00-15:00")
    db.refuses(ExclusionViolation, lambda: book(host, db.client(), "14:30-15:30"))
    db.refuses(ExclusionViolation, lambda: book(db.employee(), client, "14:30-15:30"))
    book(host, db.client(), "15:00-16:00")
    db.c.execute("UPDATE reservations SET status = 'CANCELLED' WHERE id = %s", [first])
    book(host, db.client(), "14:00-15:00")
    db.refuses(CheckViolation, lambda: book(host, client, "17:00-17:00"))


def test_tasks_depend_only_on_tasks_of_the_same_project_and_never_in_a_circle(db: Records) -> None:
    project, elsewhere = db.project(), db.project()
    a, b, c, stranger = db.task(project), db.task(project), db.task(project), db.task(elsewhere)

    def depend(before: int, after: int) -> None:
        db.c.execute(
            "INSERT INTO task_dependencies (predecessor_id, successor_id, project_id) VALUES (%s, %s, %s)",
            [before, after, project],
        )

    depend(a, b)
    depend(b, c)
    db.refuses(CheckViolation, lambda: depend(c, a))
    db.refuses(CheckViolation, lambda: depend(a, a))
    db.refuses(ForeignKeyViolation, lambda: depend(a, stranger))


def test_a_finished_task_is_complete_and_dated(db: Records) -> None:
    project = db.project()
    db.refuses(CheckViolation, lambda: db.task(project, status="COMPLETED", completion_pct=100))
    db.refuses(
        CheckViolation, lambda: db.task(project, status="COMPLETED", completion_pct=90, completed_on="2030-01-01")
    )
    db.refuses(CheckViolation, lambda: db.task(project, start_date="2030-01-02", deadline="2030-01-01"))


def test_progress_is_weighted_by_duration_and_kept_as_history(db: Records) -> None:
    project, actor = db.project(), db.user(2)
    db.task(project, start_date="2030-01-01", deadline="2030-01-30", completion_pct=100)
    db.task(project, start_date="2030-01-01", deadline="2030-01-10", completion_pct=0)
    assert float(db.c.execute("SELECT recalculate_progress(%s, %s)", [project, actor]).fetchone()[0]) == 75
    db.c.execute("SELECT recalculate_progress(%s, %s)", [project, actor])
    assert db.c.execute(
        "SELECT count(*) FROM project_progress_history WHERE project_id = %s", [project]
    ).fetchone() == (1,)
    db.refuses(InsufficientPrivilege, lambda: db.c.execute("UPDATE project_progress_history SET progress_pct = 1"))


def test_building_parts_take_their_status_from_tasks_of_their_project(db: Records) -> None:
    project, elsewhere = db.project(), db.project()
    model = db.add("building_models", project_id=project, name="M", file_key="m.glb", is_current=True)
    part = db.add(
        "building_components",
        project_id=project,
        model_id=model,
        element_key="S-1",
        name="S-1",
        category="slab",
        level=1,
    )

    def link(task: int) -> None:
        db.c.execute(
            "INSERT INTO component_task_links (component_id, task_id, project_id) VALUES (%s, %s, %s)",
            [part, task, project],
        )

    def status() -> str:
        return db.c.execute("SELECT status FROM component_status WHERE component_id = %s", [part]).fetchone()[0]

    db.refuses(ForeignKeyViolation, lambda: link(db.task(elsewhere)))
    assert status() == "NOT_LINKED"
    task = db.task(project, deadline="2999-01-01")
    link(task)
    steps = [
        ("IN_PROGRESS", "2999-01-01", None, "IN_PROGRESS"),
        ("IN_PROGRESS", "2020-01-01", None, "DELAYED"),
        ("BLOCKED", "2020-01-01", None, "BLOCKED"),
        ("COMPLETED", "2020-01-01", "2020-01-01", "COMPLETED"),
    ]
    assert status() == "NOT_STARTED"
    for task_status, deadline, done, expected in steps:
        db.c.execute(
            "UPDATE tasks SET status = %s, deadline = %s, completed_on = %s, completion_pct = 100 WHERE id = %s",
            [task_status, deadline, done, task],
        )
        assert status() == expected
    db.refuses(
        UniqueViolation,
        lambda: db.add("building_models", project_id=project, name="M2", file_key="n.glb", revision=2, is_current=True),
    )


def test_messages_and_notes_belong_to_exactly_one_record(db: Records) -> None:
    client_user, staff, project = db.user(4), db.user(3), db.project()
    db.refuses(CheckViolation, lambda: db.add("messages", author_id=staff, body="Hello"))
    db.add("messages", author_id=client_user, project_id=project, body="Hello")
    db.add("internal_notes", author_id=staff, project_id=project, body="Private")
    db.refuses(CheckViolation, lambda: db.add("internal_notes", author_id=client_user, project_id=project, body="No"))


def test_only_an_administrator_can_approve_an_assistant_action(db: Records) -> None:
    manager, admin = db.user(2), db.user(1)
    action = db.add(
        "ai_action_logs",
        acting_user_id=manager,
        agent="scheduling",
        tool="cancel",
        risk="APPROVAL",
        arguments="{}",
        outcome="AWAITING_APPROVAL",
    )
    approval = db.add("ai_approvals", action_id=action, preview="{}", expires_at="2999-01-01")
    decide = "UPDATE ai_approvals SET decision = 'APPROVED', decided_by = %s, decided_at = now() WHERE id = %s"
    db.refuses(CheckViolation, lambda: db.c.execute(decide, [manager, approval]))
    db.refuses(CheckViolation, lambda: db.c.execute(decide, [None, approval]))
    db.c.execute(decide, [admin, approval])


def test_the_activity_log_cannot_be_rewritten(db: Records) -> None:
    db.add("activity_logs", action="test.done")
    db.refuses(InsufficientPrivilege, lambda: db.c.execute("DELETE FROM activity_logs"))
    db.refuses(InsufficientPrivilege, lambda: db.c.execute("UPDATE activity_logs SET action = 'test.other'"))
