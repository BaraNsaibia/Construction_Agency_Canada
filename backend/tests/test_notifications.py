"""Notifications: who gets them, what they say, and how open browsers learn of them."""

import asyncio
import json
from zoneinfo import ZoneInfo

import psycopg
import pytest
from conftest import APP, DATABASE, World, error

from app.core.errors import AppError
from app.modules.notifications import emails
from app.modules.notifications.service import Kind
from app.realtime.hub import CHANNEL, MOST_PER_PERSON, Hub

VALUES = {
    "reference": "REQ-2026-0001",
    "title": "Laval",
    "name": "Ana",
    "type": "Site visit",
    "start": "2026-01-05T15:00:00+00:00",
    "project": "Hillcrest House",
    "deadline": "2026-01-09",
    "stars": "4",
}


def test_every_notification_has_an_email_in_both_languages() -> None:
    kinds = {k for k in Kind.__args__ if not k.endswith("_STATUS")}  # type: ignore[attr-defined]
    stated = {language: set(texts) - {"hello"} for language, texts in emails.TEXTS.items()}
    assert stated["en"] == stated["fr"]
    assert {k for k in stated["en"] if "." not in k} == kinds
    for language, texts in stated.items():
        for key in texts:
            kind, _, status = key.partition(".")
            params = VALUES | ({"status": status} if status else {})
            subject, body = emails.compose(
                kind, params, language, "Ana", "Corbel", "https://x.example/a", ZoneInfo("America/Toronto")
            )
            assert "{" not in subject + body
            assert "https://x.example/a" in body


def test_words_from_a_form_never_become_a_link_or_a_header() -> None:
    params = {
        "name": "Win\r\nBcc: a@b.example https://evil.example {link}",
        "reference": "R",
        "title": "www.evil.example",
    }
    subject, body = emails.compose("NEW_REQUEST", params, "en", "Bo", "Corbel", None, ZoneInfo("UTC"))
    assert "\n" not in subject and "://" not in body and "www." not in body


def test_times_are_written_in_company_time() -> None:
    zone, start = (
        ZoneInfo("America/Toronto"),
        {"reference": "R", "type": "Visite", "start": "2026-07-06T17:05:00+00:00"},
    )
    assert (
        "Monday, July 6, 2026, 1:05 p.m."
        in emails.compose("RESERVATION_CONFIRMED", start, "en", "A", "C", None, zone)[1]
    )
    assert (
        "lundi 6 juillet 2026, 13 h 05" in emails.compose("RESERVATION_CONFIRMED", start, "fr", "A", "C", None, zone)[1]
    )


def test_people_only_see_and_mark_their_own(world: World) -> None:
    one, two = world.person("CLIENT"), world.person("CLIENT")
    for person in (one, two):
        world.sql(
            "INSERT INTO notifications (user_id, kind, entity_type, entity_id, params) VALUES (%s, 'MESSAGE', 'project', 1, '{}')",
            person.user_id,
        )
    mine, theirs = one.signed_in(), two.signed_in()
    assert mine.get("/notifications").json()["total"] == 1
    assert mine.post("/notifications/read", {}).status_code == 204
    assert (mine.get("/notifications/unread").json(), theirs.get("/notifications/unread").json()) == (
        {"count": 0},
        {"count": 1},
    )


def test_several_messages_send_one_email_until_they_are_read(world: World) -> None:
    client, manager = world.person("CLIENT"), world.person("PROJECT_MANAGER")
    project = world.project(client, manager)
    team, browser = manager.signed_in(), client.signed_in()

    def say(text: str) -> int:
        assert team.post(f"/projects/{project}/messages", {"body": text}).status_code == 201
        return sum("New message" in s for s, _ in world.emails(client.email))

    assert [say("One"), say("Two")] == [1, 1]
    browser.post("/notifications/read", {"entity": "project", "reference": project})
    assert say("Three") == 2
    assert "Three" not in str(world.emails(client.email))


def test_the_database_announces_a_notification_only_when_it_is_kept(world: World) -> None:
    person = world.person("CLIENT")
    insert = "INSERT INTO notifications (user_id, kind, entity_type, entity_id, params) VALUES (%s, 'MESSAGE', 'project', 1, '{\"title\": \"Secret\"}')"
    url = f"postgresql://{APP}/{DATABASE}"
    with psycopg.connect(url, autocommit=True) as listener, psycopg.connect(url) as writer:
        listener.execute(f"LISTEN {CHANNEL}")
        writer.execute(insert, [person.user_id])
        writer.rollback()
        writer.execute(insert, [person.user_id])
        writer.commit()
        heard = [json.loads(n.payload) for n in listener.notifies(timeout=2, stop_after=1)]
        heard += [json.loads(n.payload) for n in listener.notifies(timeout=0.3)]
    assert [h for h in heard if h["user"] == person.user_id] == [{"user": person.user_id, "topic": "project"}]


def test_the_hub_delivers_to_the_right_person(world: World) -> None:
    async def run() -> None:
        hub = Hub()
        listening = asyncio.create_task(hub.listen())
        async with hub.subscribe(1, staff=True) as one, hub.subscribe(2, staff=False) as two:
            assert await asyncio.wait_for(one.get(), 5) == "everything"
            assert await asyncio.wait_for(two.get(), 5) == "everything"
            await asyncio.to_thread(
                world.sql, 'SELECT pg_notify(\'corbel_live\', \'{"user": 1, "topic": "request"}\')::text'
            )
            assert await asyncio.wait_for(one.get(), 5) == "request"
            # The working screens of the team hear about every record, clients only about their own.
            await asyncio.to_thread(
                world.sql, 'SELECT pg_notify(\'corbel_live\', \'{"staff": true, "topic": "tasks"}\')::text'
            )
            assert await asyncio.wait_for(one.get(), 5) == "tasks"
            assert two.empty()
            for _ in range(100):
                hub.send(1, "project")  # a stalled browser never blocks the others
        assert not hub._listeners
        listening.cancel()

        async with asyncio.TaskGroup() as group:
            crowd = [hub.subscribe(3, staff=False) for _ in range(MOST_PER_PERSON)]
            for place in crowd:
                await group.create_task(place.__aenter__())
        with pytest.raises(AppError):
            hub.require_room(3)
        for place in crowd:
            await place.__aexit__(None, None, None)

    world.loop.run_until_complete(run())


def test_live_updates_need_an_account(world: World) -> None:
    assert error(world.visitor().get("/events")) == "NOT_SIGNED_IN"
