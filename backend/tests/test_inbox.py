"""What visitors send through the website, and the inbox in which administrators read it."""

from typing import Any

import pytest
from conftest import World, error


def request(world: World, **changes: Any) -> dict[str, Any]:
    return {
        "contact_name": "Zoé Lavoie", "contact_email": "zoe@corbel.example", "contact_phone": "+1 514-555-0100",
        "service": world.service(), "location": "Laval", "description": "A garage\nwith a loft", "language": "fr",
    } | changes  # fmt: skip


QUESTION = {"name": "Omar Haddad", "email": "omar@corbel.example", "phone": None, "message": "Do you build saunas?"}


def test_a_quote_request_reaches_the_inbox(world: World) -> None:
    admin = world.person()
    sent = world.visitor().post("/public/requests", request(world))
    assert sent.status_code == 201
    reference = sent.json()["reference"]
    browser = admin.signed_in()
    found = browser.get(f"/inbox/{reference}").json()
    assert found.pop("created_at")
    assert found == {
        "reference": reference, "kind": "REQUEST", "name": "Zoé Lavoie", "email": "zoe@corbel.example",
        "phone": "+1 514-555-0100", "service_en": "Garages", "service_fr": "Garages neufs", "location": "Laval",
        "message": "A garage\nwith a loft", "handled_at": None, "handled_by": None, "is_demonstration": False,
    }  # fmt: skip
    assert browser.get("/inbox").json()["items"][0]["reference"] == reference
    # The visitor gets a receipt that repeats nothing they typed. The administrator gets a link to the message.
    subject, body = world.emails("zoe@corbel.example")[-1]
    assert reference in subject and "Laval" not in body and "http" not in body
    subject, body = world.emails(admin.email)[-1]
    assert subject == f"New quote request {reference}"
    assert f"/workspace/messages/{reference}" in body and "Zoé Lavoie" in body and "loft" not in body


def test_a_question_reaches_the_inbox(world: World) -> None:
    admin = world.person()
    world.sql("UPDATE users SET language = 'fr' WHERE id = %s", admin.user_id)
    assert world.visitor().post("/public/contact", QUESTION).status_code == 202
    found = admin.signed_in().get("/inbox", params={"kind": "QUESTION"}).json()["items"][0]
    assert (found["name"], found["message"], found["service_en"]) == ("Omar Haddad", "Do you build saunas?", None)
    subject, body = world.emails(admin.email)[-1]
    assert subject == "Nouvelle question du site web" and f"/fr/bureau/messages/{found['reference']}" in body


def test_words_from_strangers_never_become_a_link_in_an_email(world: World) -> None:
    admin = world.person()
    world.visitor().post("/public/contact", QUESTION | {"name": "See https://evil.example now"})
    assert "https://evil" not in world.emails(admin.email)[-1][1]


@pytest.mark.parametrize(
    "changes",
    [
        {"contact_name": " "},
        {"contact_email": "nobody"},
        {"contact_phone": "call me"},
        {"service": "no-such-service"},
        {"description": "x" * 4001},
        {"is_demonstration": True},
    ],
)
def test_an_incomplete_request_is_refused(world: World, changes: dict[str, Any]) -> None:
    answer = world.visitor().post("/public/requests", request(world) | changes)
    assert (answer.status_code, error(answer)) == (422, "VALIDATION_FAILED")
    assert [f["field"] for f in answer.json()["error"]["fields"]] == list(changes)


def test_the_form_cannot_be_used_to_flood_the_inbox(world: World) -> None:
    visitor, mail = world.visitor(), {"email": "often@corbel.example"}
    assert [visitor.post("/public/contact", QUESTION | mail).status_code for _ in range(6)] == [202] * 5 + [429]
    # Another address from the same place still gets through, until that place has sent ten.
    codes = [
        visitor.post("/public/contact", QUESTION | {"email": f"n{n}@corbel.example"}).status_code for n in range(5)
    ]
    assert codes == [202] * 4 + [429]


def test_the_inbox_is_searched_filtered_and_paged(world: World) -> None:
    world.sql("DELETE FROM contact_submissions")
    world.sql("DELETE FROM service_requests")
    browser = world.person().signed_in()
    asked = world.visitor().post("/public/requests", request(world, location="Gatineau 100%")).json()["reference"]
    for n in range(3):
        world.visitor().post("/public/contact", QUESTION | {"name": f"Visitor {n}", "email": f"v{n}@corbel.example"})

    def names(**where: Any) -> list[str]:
        return [m["name"] for m in browser.get("/inbox", params=where).json()["items"]]

    assert names() == ["Visitor 2", "Visitor 1", "Visitor 0", "Zoé Lavoie"]
    assert names(kind="REQUEST") == names(q="gatineau") == names(q="100%") == names(q=asked.lower()) == ["Zoé Lavoie"]
    assert names(q="1%") == names(q="nobody") == []
    assert names(page=2, page_size=3) == ["Zoé Lavoie"]
    assert names(kind="QUESTION", q="V1@") == ["Visitor 1"]
    page = browser.get("/inbox", params={"kind": "REQUEST"}).json()
    assert (page["total"], page["waiting"]) == (1, 4)


def test_a_message_is_marked_as_handled_and_reopened(world: World) -> None:
    admin = world.person()
    browser, visitor = admin.signed_in(), world.visitor()
    visitor.post("/public/contact", QUESTION | {"email": "twice@corbel.example"})
    question = browser.get("/inbox", params={"q": "twice@"}).json()["items"][0]["reference"]
    for reference in (visitor.post("/public/requests", request(world)).json()["reference"], question):
        waiting = browser.get("/inbox").json()["waiting"]
        done = browser.put(f"/inbox/{reference}/handled", {"handled": True}).json()
        assert done["handled_at"] and done["handled_by"].startswith("Person ")
        # Doing it twice changes nothing.
        assert browser.put(f"/inbox/{reference}/handled", {"handled": True}).json() == done
        assert browser.get("/inbox").json()["waiting"] == waiting - 1
        for handled, listed in ((True, True), (False, False)):
            items = browser.get("/inbox", params={"handled": handled, "page_size": 100}).json()["items"]
            assert (reference in [m["reference"] for m in items]) == listed
        again = browser.put(f"/inbox/{reference}/handled", {"handled": False}).json()
        assert (again["handled_at"], again["handled_by"]) == (None, None)
    logged = world.sql("SELECT array_agg(action ORDER BY id) FROM activity_logs WHERE user_id = %s AND action LIKE '%%ed' AND entity_type <> 'user'", admin.user_id)  # fmt: skip
    assert logged == ["request.handled", "request.reopened", "contact.handled", "contact.reopened"]


@pytest.mark.parametrize("reference", ["REQ-1999-0001", "Q-999999"])
def test_an_unknown_message_is_not_found(world: World, reference: str) -> None:
    browser = world.person().signed_in()
    assert browser.get(f"/inbox/{reference}").status_code == 404
    assert browser.put(f"/inbox/{reference}/handled", {"handled": True}).status_code == 404
    assert browser.get("/inbox/Q-0").status_code == browser.get("/inbox/other").status_code == 422
