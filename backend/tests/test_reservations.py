"""Appointments: free times, one booking per time, moving and cancelling."""

from collections.abc import Iterator
from datetime import UTC, date, datetime, time, timedelta
from zoneinfo import ZoneInfo

import pytest
from conftest import Browser, Person, World, error

from app.modules.reservations.calendar import Hours, open_starts

ZONE = ZoneInfo("America/Toronto")
DAY = date.today() + timedelta(days=21 - date.today().weekday())  # a Monday
OFFICE = [Hours(1, time(9), time(12))]


def at(hour: int, minute: int = 0, day: date = DAY) -> str:
    return datetime.combine(day, time(hour, minute), ZONE).astimezone(UTC).isoformat()


def test_free_starts_leave_out_what_is_taken_and_what_does_not_fit() -> None:
    monday = date(2030, 1, 7)
    taken = [(datetime(2030, 1, 7, 15, tzinfo=UTC), datetime(2030, 1, 7, 15, 30, tzinfo=UTC))]
    starts = open_starts(monday, monday + timedelta(days=6), OFFICE, taken, timedelta(minutes=60), ZONE)
    assert [f"{s.astimezone(ZONE):%H:%M}" for s in starts] == ["09:00", "10:30", "11:00"]


def test_office_hours_follow_the_clock_change() -> None:
    before, after = date(2030, 3, 4), date(2030, 3, 11)
    starts = list(open_starts(before, after, [Hours(1, time(9), time(10))], [], timedelta(minutes=60), ZONE))
    assert [(s.day, s.hour) for s in starts] == [(4, 14), (11, 13)]


class Office:
    def __init__(self, world: World):
        self.world = world
        self.host = world.person("PROJECT_MANAGER")
        world.sql("UPDATE employees SET takes_appointments = (id = %s)", self.host.profile_id)
        world.sql("DELETE FROM availability_rules")
        world.sql("DELETE FROM availability_exceptions")
        world.sql(
            "INSERT INTO availability_rules (weekday, starts, ends) SELECT d, '09:00', '12:00' FROM generate_series(1, 5) d"
        )
        world.sql(
            "INSERT INTO appointment_types (code, name_en, name_fr, duration_minutes) VALUES ('test-visit', 'Visit', 'Visite', 60) "
            "ON CONFLICT (code) DO UPDATE SET is_active = true"
        )

    def starts(self, browser: Browser, **query: str) -> list[str]:
        params = {"type": "test-visit", "from": DAY.isoformat(), "to": DAY.isoformat()} | query
        answer = browser.get("/portal/availability", params=params)
        assert answer.status_code == 200, answer.text
        return [f"{datetime.fromisoformat(s).astimezone(ZONE):%H:%M}" for s in answer.json()["starts"]]


def book(browser: Browser, start: str, **more: str):
    return browser.post("/portal/reservations", {"type": "test-visit", "start": start, **more})


@pytest.fixture
def office(world: World) -> Iterator[Office]:
    yield Office(world)
    world.sql("UPDATE employees SET takes_appointments = false")


@pytest.fixture
def client(world: World) -> Person:
    return world.person("CLIENT")


ALL = ["09:00", "09:30", "10:00", "10:30", "11:00"]


def test_a_booking_takes_the_time_for_everyone(world: World, office: Office, client: Person) -> None:
    browser, other = client.signed_in(), world.person("CLIENT").signed_in()
    assert office.starts(browser) == ALL
    answer = book(browser, at(9, 30), note="Bring the plans", location="Laval")
    assert answer.status_code == 201
    mine = browser.get("/portal/reservations").json()[0]
    assert (mine["reference"], mine["status"], mine["note"], mine["location"]) == (
        answer.json()["reference"],
        "PENDING",
        "Bring the plans",
        "Laval",
    )
    assert mine["host"] is None and mine["can_change"]
    assert office.starts(other) == ["10:30", "11:00"]
    assert error(book(other, at(9, 30))) == "SLOT_TAKEN"
    assert other.get("/portal/reservations").json() == []
    assert any(mine["reference"] in s for s, _ in world.emails(office.host.email))
    subject, body = world.emails(client.email)[-1]
    assert mine["reference"] in subject and "Monday" in body and "9:30 a.m." in body and "/portal/appointments" in body


def test_two_people_cannot_book_the_same_time_at_the_same_moment(world: World, office: Office) -> None:
    people = [world.person("CLIENT").signed_in() for _ in range(6)]
    # Overlapping, not only identical, times.
    answers = world.together(
        *(
            (b, "/portal/reservations", {"type": "test-visit", "start": at(10, 30 * (i % 2))})
            for i, b in enumerate(people)
        )
    )
    assert sorted(a.status_code for a in answers) == [201, 409, 409, 409, 409, 409]
    assert world.sql("SELECT count(*) FROM reservations WHERE host_employee_id = %s", office.host.profile_id) == 1


def test_two_employees_can_receive_two_clients_at_once(world: World, office: Office) -> None:
    second = world.person("EMPLOYEE")
    world.sql("UPDATE employees SET takes_appointments = true WHERE id = %s", second.profile_id)
    people = [world.person("CLIENT").signed_in() for _ in range(3)]
    answers = world.together(*((b, "/portal/reservations", {"type": "test-visit", "start": at(9)}) for b in people))
    assert sorted(a.status_code for a in answers) == [201, 201, 409]
    # One person cannot be in two places, even when someone is free.
    client = people[[a.status_code for a in answers].index(409)]
    assert book(client, at(10)).status_code == 201
    assert error(book(client, at(10, 30))) == "SLOT_TAKEN"


def test_times_outside_the_calendar_are_refused(world: World, office: Office, client: Person) -> None:
    browser = client.signed_in()
    tomorrow = (datetime.now(ZONE) + timedelta(hours=20)).date()
    for start in (
        at(8),
        at(11, 30),
        at(9, 10),
        at(9, day=DAY + timedelta(days=5)),
        at(9, day=DAY + timedelta(days=200)),
        at(9, day=date(2020, 1, 6)),
        at(0, day=tomorrow),
    ):
        assert error(book(browser, start)) == "SLOT_TAKEN"
    assert book(browser, "2030-01-07T09:00:00").status_code == 422  # no time zone
    world.sql(
        "INSERT INTO availability_exceptions (during, reason) VALUES (tstzrange(%s, %s), 'Holiday')", at(0), at(10)
    )
    assert office.starts(browser) == ["10:00", "10:30", "11:00"]
    world.sql(
        "INSERT INTO availability_rules (employee_id, weekday, starts, ends) VALUES (%s, 1, '14:00', '15:00')",
        office.host.profile_id,
    )
    assert office.starts(browser) == ["14:00"]


def test_moving_keeps_the_old_time_until_the_new_one_is_certain(world: World, office: Office, client: Person) -> None:
    browser, other = client.signed_in(), world.person("CLIENT").signed_in()
    first = book(browser, at(9)).json()["reference"]
    assert book(other, at(11)).status_code == 201
    assert office.starts(browser, moving=first) == ["09:00", "09:30", "10:00"]
    assert office.starts(other) == ["10:00"]
    assert error(browser.post(f"/portal/reservations/{first}/reschedule", {"start": at(11)})) == "SLOT_TAKEN"
    assert browser.get("/portal/reservations").json()[0]["status"] == "PENDING"
    second = browser.post(f"/portal/reservations/{first}/reschedule", {"start": at(9, 30)}).json()["reference"]
    records = {r["reference"]: r for r in browser.get("/portal/reservations").json()}
    assert (records[first]["status"], records[first]["moved_to"]) == ("CANCELLED", second)
    assert (records[second]["status"], records[second]["moved_from"]) == ("PENDING", first)
    assert error(browser.post(f"/portal/reservations/{first}/reschedule", {"start": at(10)})) == "APPOINTMENT_FIXED"


def test_confirming_and_cancelling(world: World, office: Office, client: Person) -> None:
    browser, host = client.signed_in(), office.host.signed_in()
    waiting, confirmed = (book(browser, at(h)).json()["reference"] for h in (9, 10))
    assert browser.post(f"/portal/reservations/{waiting}/cancel", {}).status_code == 204
    assert host.post(f"/reservations/{waiting}/confirm", {}).status_code == 409
    assert world.person("PROJECT_MANAGER").signed_in().post(f"/reservations/{confirmed}/confirm", {}).status_code == 404
    assert host.post(f"/reservations/{confirmed}/confirm", {"message": "See you at the gate."}).status_code == 204
    record = {r["reference"]: r for r in browser.get("/portal/reservations").json()}[confirmed]
    assert (record["status"], record["message"]) == ("CONFIRMED", "See you at the gate.") and record["host"]
    # A confirmed appointment stays booked until the team decides.
    assert browser.post(f"/portal/reservations/{confirmed}/cancel", {"reason": "Ill"}).status_code == 204
    record = {r["reference"]: r for r in browser.get("/portal/reservations").json()}[confirmed]
    assert (record["status"], record["cancellation_requested"], record["can_change"]) == ("CONFIRMED", True, False)
    assert "10:00" not in office.starts(browser)
    assert any("Cancellation requested" in s for s, _ in world.emails(office.host.email))
    assert host.post(f"/reservations/{confirmed}/cancel", {}).status_code == 204
    assert office.starts(browser) == ALL
    assert "Your appointment is cancelled" in [s for s, _ in world.emails(client.email)]


def test_appointments_of_others_stay_out_of_reach(world: World, office: Office, client: Person) -> None:
    reference = book(client.signed_in(), at(9)).json()["reference"]
    stranger = world.person("CLIENT").signed_in()
    assert stranger.post(f"/portal/reservations/{reference}/cancel", {}).status_code == 404
    assert stranger.post(f"/portal/reservations/{reference}/reschedule", {"start": at(10)}).status_code == 404
    project = world.project(client)
    assert book(stranger, at(10), project=project).status_code == 404
    query = {"type": "test-visit", "from": DAY.isoformat(), "to": DAY.isoformat(), "moving": reference}
    assert stranger.get("/portal/availability", params=query).status_code == 404
    query = {"type": "test-visit", "from": "2030-01-01", "to": "2031-01-01"}
    assert stranger.get("/portal/availability", params=query).status_code == 422


def test_the_team_moves_an_appointment_and_the_client_hears_it(world: World, office: Office, client: Person) -> None:
    browser, host = client.signed_in(), office.host.signed_in()
    reference = book(browser, at(9), note="Bring the plans").json()["reference"]
    assert host.get(f"/reservations/{reference}").json()["actions"] == ["confirm", "reject", "move"]
    assert host.post(f"/reservations/{reference}/confirm", {}).status_code == 204
    free = host.get("/availability", params={"type": "test-visit", "from": DAY.isoformat(), "to": DAY.isoformat(), "moving": reference}).json()  # fmt: skip
    assert [h["host_id"] for h in free["hosts"]] == [office.host.profile_id] and len(free["hosts"][0]["starts"]) == 5
    assert error(host.post(f"/reservations/{reference}/move", {"start": at(20)})) == "SLOT_TAKEN"
    assert host.get(f"/reservations/{reference}").json()["status"] == "CONFIRMED"
    moved = host.post(f"/reservations/{reference}/move", {"start": at(11), "message": "The crane is busy."})
    assert moved.status_code == 201
    now = host.get(f"/reservations/{moved.json()['reference']}").json()
    assert (now["status"], now["moved_from"], now["client_note"]) == ("CONFIRMED", reference, "Bring the plans")
    assert now["client_email"] == client.email
    assert host.get(f"/reservations/{reference}").json()["moved_to"] == now["reference"]
    assert "new time" in world.emails(client.email)[-1][0]
    stranger = world.person("PROJECT_MANAGER").signed_in()
    assert stranger.get(f"/reservations/{reference}").status_code == 404
    assert stranger.get("/reservations").json()["total"] == 0


def test_an_administrator_books_for_a_client_only_where_it_is_free(
    world: World, office: Office, client: Person
) -> None:
    admin = world.person("ADMIN").signed_in()
    data = {"client_id": client.profile_id, "type": "test-visit", "start": at(9), "message": "As agreed by phone."}
    made = admin.post("/reservations", data)
    assert made.status_code == 201
    assert error(admin.post("/reservations", data | {"client_id": world.person("CLIENT").profile_id})) == "SLOT_TAKEN"
    foreign = world.project(world.person("CLIENT"))
    assert error(admin.post("/reservations", data | {"start": at(11), "project": foreign})) == "VALIDATION_FAILED"
    assert client.signed_in().get("/portal/reservations").json()[0]["status"] == "CONFIRMED"
    assert office.host.signed_in().get("/notifications").json()["items"][0]["kind"] == "RESERVATION_ASSIGNED"
    week = {"from": DAY.isoformat(), "to": (DAY + timedelta(days=6)).isoformat()}
    assert made.json()["reference"] in admin.get("/reservations", params=week).text
    assert admin.get("/reservations", params={"from": "2001-01-01", "to": "2001-01-07"}).json()["total"] == 0


def test_the_team_can_keep_an_appointment_the_client_wanted_to_cancel(
    world: World, office: Office, client: Person
) -> None:
    browser, host = client.signed_in(), office.host.signed_in()
    reference = book(browser, at(9)).json()["reference"]
    host.post(f"/reservations/{reference}/confirm", {})
    browser.post(f"/portal/reservations/{reference}/cancel", {"reason": "Rain"})
    assert [r["reference"] for r in host.get("/reservations", params={"waiting": True}).json()["items"]] == [reference]
    assert error(host.post(f"/reservations/{reference}/keep", {})) == "VALIDATION_FAILED"
    assert host.post(f"/reservations/{reference}/keep", {"message": "We have a tent."}).status_code == 204
    mine = browser.get("/portal/reservations").json()[0]
    assert (mine["status"], mine["cancellation_requested"], mine["message"]) == ("CONFIRMED", False, "We have a tent.")


def test_hours_and_closed_days_decide_what_clients_can_book(world: World, office: Office, client: Person) -> None:
    admin, browser = world.person("ADMIN").signed_in(), client.signed_in()
    hours = lambda **values: admin.call("PUT", "/working-hours", json=values)  # noqa: E731
    overlap = [{"weekday": 1, "starts": "09:00", "ends": "12:00"}, {"weekday": 1, "starts": "11:00", "ends": "13:00"}]
    assert error(hours(hours=overlap)) == "VALIDATION_FAILED"
    own = [{"weekday": 1, "starts": "13:00", "ends": "14:00"}]
    assert hours(employee_id=office.host.profile_id, hours=own).status_code == 204
    assert office.starts(browser) == ["13:00"]
    assert hours(employee_id=office.host.profile_id, hours=[]).status_code == 204
    assert office.starts(browser) == ALL
    reference = book(browser, at(9)).json()["reference"]
    closed = admin.post("/closures", {"start": at(0), "end": at(23), "reason": "Holiday"})
    assert closed.status_code == 201 and reference in closed.json()["clashes"]
    assert office.starts(browser) == []
    assert admin.delete(f"/closures/{closed.json()['id']}").status_code == 204
    assert office.starts(browser) == ["10:00", "10:30", "11:00"]
