"""Quote requests, their files, remarks and conversations."""

import hashlib
from pathlib import Path

import pytest
from conftest import World, error

from app.core.config import get_settings

PDF = b"%PDF-1.7\n" + b"plan " * 50
PNG = b"\x89PNG\r\n\x1a\n" + b"\0" * 40


def form(service: str, /, **changes: object) -> dict[str, object]:
    return {
        "contact_name": "Ana Roy", "contact_phone": "+1 514-555-0100", "service": service, "construction_type": "Garage",
        "location": "Laval, Quebec", "description": "A garage.\nTwo cars.", "estimated_budget": "85000.50",
        "desired_start": "2090-05-01", "preferred_date": "2090-04-10", "preferred_time": "14:30", "additional_requirements": "Heated floor",
    } | changes  # fmt: skip


def upload(browser, path: str, data: bytes, name: str = "plan.pdf"):
    return browser.call("POST", path, content=data, headers={"X-File-Name": name})


def stored_files() -> list[Path]:
    return [p for p in Path(get_settings().files_dir).rglob("*") if p.is_file()]


def test_a_request_is_saved_complete_and_everyone_concerned_is_told(world: World) -> None:
    admin, client = world.person("ADMIN"), world.person("CLIENT")
    browser, service = client.signed_in(), world.service()
    answer = browser.post("/portal/requests", form(service))
    assert answer.status_code == 201
    reference = answer.json()["reference"]
    row = world.sql(
        "SELECT to_jsonb(r) || jsonb_build_object('code', s.code) FROM service_requests r JOIN services s ON s.id = service_id WHERE reference = %s",
        reference,
    )
    assert row["client_id"] == client.profile_id
    assert row["status"] == "NEW"
    assert row["code"] == service
    assert row["contact_email"] == client.email
    assert row["contact_phone"] == "+1 514-555-0100"
    assert row["construction_type"] == "Garage"
    assert row["description"] == "A garage.\nTwo cars."
    assert row["estimated_budget"] == 85000.5
    assert row["desired_start"] == "2090-05-01"
    assert row["additional_requirements"] == "Heated floor"
    detail = browser.get(f"/portal/requests/{reference}").json()
    # 14:30 in Montréal, in summer time.
    assert detail["preferred_appointment"] == "2090-04-10T18:30:00Z"
    assert [s["status"] for s in detail["history"]] == ["NEW"]
    assert any(reference in subject for subject, _ in world.emails(admin.email))
    assert any(reference in subject for subject, _ in world.emails(client.email))
    assert admin.signed_in().get("/notifications").json()["items"][0]["params"]["reference"] == reference


def test_a_request_with_mistakes_is_refused_field_by_field(world: World) -> None:
    browser, service = world.person("CLIENT").signed_in(), world.service()
    for changes, field in [
        ({"location": "  "}, "location"),
        ({"description": "x" * 4001}, "description"),
        ({"estimated_budget": -1}, "estimated_budget"),
        ({"desired_start": "2001-01-01"}, "desired_start"),
        ({"preferred_date": "2001-01-01"}, "preferred_date"),
        ({"service": "none-such"}, "service"),
        ({"contact_name": "A\nB"}, "contact_name"),
        ({"status": "APPROVED"}, "status"),
        ({"client_id": 1}, "client_id"),
    ]:
        answer = browser.post("/portal/requests", form(service, **changes))
        assert answer.status_code == 422
        assert field in [f["field"] for f in answer.json()["error"]["fields"]]
    assert browser.get("/portal/requests").json() == []


def test_files_are_kept_and_only_their_owner_can_open_them(world: World) -> None:
    client, stranger = world.person("CLIENT").signed_in(), world.person("CLIENT").signed_in()
    reference = client.post("/portal/requests", form(world.service())).json()["reference"]
    path = f"/portal/requests/{reference}/files"
    saved = upload(client, path, PDF, "Plan%20du%20garage%20%C3%A9tage.pdf")
    assert saved.status_code == 201
    document = saved.json()
    assert (document["title"], document["mime_type"], document["size_bytes"]) == (
        "Plan du garage étage.pdf",
        "application/pdf",
        len(PDF),
    )
    assert world.sql("SELECT sha256 FROM documents WHERE id = %s", document["id"]) == hashlib.sha256(PDF).digest()
    opened = client.get(f"/portal/documents/{document['id']}/content")
    assert opened.content == PDF
    assert opened.headers["content-disposition"].startswith("attachment")
    assert opened.headers["x-content-type-options"] == "nosniff"
    assert [d["title"] for d in client.get(f"/portal/requests/{reference}").json()["documents"]] == [
        "Plan du garage étage.pdf"
    ]
    assert client.get("/portal/documents").json()[0]["owner_reference"] == reference

    assert stranger.get(f"/portal/documents/{document['id']}/content").status_code == 404
    assert stranger.get("/portal/documents").json() == []
    before = len(stored_files())
    assert upload(stranger, path, PDF).status_code == 404
    assert world.person("ADMIN").signed_in().get(f"/portal/documents/{document['id']}/content").status_code == 403
    assert len(stored_files()) == before


@pytest.mark.parametrize(
    "data",
    [
        b"<html><script>alert(1)</script>",
        b"<svg xmlns='http://www.w3.org/2000/svg'/>",
        b"MZ\x90\0" + b"\0" * 60,
        b"",
        b"PK\x03\x04zip",
    ],
)
def test_other_kinds_of_files_are_refused_whatever_their_name(world: World, data: bytes) -> None:
    client = world.person("CLIENT").signed_in()
    reference = client.post("/portal/requests", form(world.service())).json()["reference"]
    before = stored_files()
    answer = upload(client, f"/portal/requests/{reference}/files", data, "plan.pdf")
    assert (answer.status_code, error(answer)) == (415, "FILE_TYPE_REFUSED")
    assert stored_files() == before


def test_file_names_cannot_mislead_or_escape(world: World) -> None:
    client = world.person("CLIENT").signed_in()
    reference = client.post("/portal/requests", form(world.service())).json()["reference"]
    names = {
        "..%2F..%2Fetc%2Fpasswd": "passwd.png", "photo.exe": "photo.exe.png", "C:%5Cx%5Cphoto.PNG": "photo.png",
        "a%0D%0AX-Evil%3A1.png": "aX-Evil:1.png", "%FF%FE": "��.png", "%20": "file.png",
    }  # fmt: skip
    for sent, kept in names.items():
        saved = upload(client, f"/portal/requests/{reference}/files", PNG, sent)
        assert saved.json()["title"] == kept
        assert client.get(f"/portal/documents/{saved.json()['id']}/content").status_code == 200


def test_a_file_that_is_too_large_leaves_nothing_behind(world: World) -> None:
    client = world.person("CLIENT").signed_in()
    reference = client.post("/portal/requests", form(world.service())).json()["reference"]
    before = stored_files()

    async def endless():
        yield b"%PDF-1.7\n"
        for _ in range(21):
            yield b"x" * 1024 * 1024

    answer = client.call(
        "POST", f"/portal/requests/{reference}/files", content=endless(), headers={"X-File-Name": "a.pdf"}
    )
    assert answer.status_code == 413
    assert stored_files() == before
    # The larger limit applies to files only.
    assert client.call("POST", "/portal/requests", content=b" " * 300_000).status_code == 413


def test_visitors_can_ask_too_and_find_their_request_once_registered(world: World) -> None:
    admin, visitor, service = world.person("ADMIN"), world.visitor(), world.service()
    email = "garage-visitor@corbel.example"
    answer = visitor.post("/public/requests", form(service, contact_email=email, language="fr"))
    assert answer.status_code == 201
    reference = answer.json()["reference"]
    assert world.sql("SELECT client_id FROM service_requests WHERE reference = %s", reference) is None
    subject, body = world.emails(email)[-1]
    assert subject == f"Nous avons reçu votre demande {reference}"
    # The address is not confirmed: nothing from the form is repeated to it.
    assert "Laval" not in body and "Ana" not in body
    assert any(reference in s for s, _ in world.emails(admin.email))
    client = world.person("CLIENT", email=email, verified=False)
    world.visitor().post("/auth/register", {"full_name": "X", "email": email, "password": "another good password"})
    assert world.visitor().login(client.email).status_code != 204
    token = world.link(email)
    browser = world.visitor()
    done = browser.post("/auth/verify-email", {"token": token, "password": "another good password"})
    if done.status_code != 204:
        done = browser.post("/auth/verify-email", {"token": token, "password": "correct horse battery"})
    assert done.status_code == 204
    assert [r["reference"] for r in browser.get("/portal/requests").json()] == [reference]


def test_the_contact_form_is_saved_and_limited(world: World) -> None:
    admin, visitor = world.person("ADMIN"), world.visitor()
    note = {"name": "Jo", "email": "jo-contact@corbel.example", "message": "Do you work in Ottawa?"}
    assert visitor.post("/public/contact", note).status_code == 202
    assert world.sql("SELECT message FROM contact_submissions WHERE email = %s", note["email"]) == note["message"]
    assert any("website" in s for s, _ in world.emails(admin.email))
    codes = [visitor.post("/public/contact", note).status_code for _ in range(6)]
    assert codes[:4] == [202] * 4 and codes[-1] == 429


def test_our_question_and_the_clients_answer(world: World) -> None:
    admin, client = world.person("ADMIN"), world.person("CLIENT")
    browser, office = client.signed_in(), admin.signed_in()
    reference = browser.post("/portal/requests", form(world.service())).json()["reference"]
    review = f"/requests/{reference}/status"
    assert error(office.post(review, {"status": "INFO_REQUESTED"})) == "VALIDATION_FAILED"
    assert office.post(review, {"status": "INFO_REQUESTED", "message": "How wide is the lot?"}).status_code == 204
    detail = browser.get(f"/portal/requests/{reference}").json()
    assert (detail["status"], detail["history"][-1]["message"]) == ("INFO_REQUESTED", "How wide is the lot?")
    assert any("more information" in s for s, _ in world.emails(client.email))

    assert browser.post(f"/portal/requests/{reference}/messages", {"body": "Fifteen metres."}).status_code == 201
    assert browser.get(f"/portal/requests/{reference}").json()["status"] == "UNDER_REVIEW"
    talk = office.get(f"/requests/{reference}/messages").json()
    assert [(m["body"], m["mine"], m["from_team"]) for m in talk] == [("Fifteen metres.", False, False)]
    assert office.post(f"/requests/{reference}/messages", {"body": "Thank you."}).status_code == 201
    thread = browser.get("/portal/messages").json()[0]
    assert (thread["reference"], thread["last_message"], thread["last_from_team"], thread["unread"]) == (
        reference,
        "Thank you.",
        True,
        True,
    )
    browser.post("/notifications/read", {"entity": "request", "reference": reference})
    assert browser.get("/portal/messages").json()[0]["unread"] is False


def test_a_request_can_be_withdrawn_until_it_is_decided(world: World) -> None:
    client = world.person("CLIENT").signed_in()
    reference = client.post("/portal/requests", form(world.service())).json()["reference"]
    assert client.post(f"/portal/requests/{reference}/withdraw").status_code == 204
    assert client.get(f"/portal/requests/{reference}").json()["status"] == "CANCELLED"
    assert error(client.post(f"/portal/requests/{reference}/withdraw")) == "REQUEST_DECIDED"
    assert error(upload(client, f"/portal/requests/{reference}/files", PDF)) == "REQUEST_DECIDED"
    assert error(client.post(f"/portal/requests/{reference}/messages", {"body": "Hi"})) == "CONVERSATION_CLOSED"


def test_a_remark_follows_its_steps_and_the_client_hears_of_each(world: World) -> None:
    admin, client, manager = world.person("ADMIN"), world.person("CLIENT"), world.person("PROJECT_MANAGER")
    project, browser = world.project(client, manager), client.signed_in()
    data = {
        "category": "TECHNICAL_ISSUE",
        "subject": "Water on the stair",
        "description": "Level 1.",
        "project": project,
    }
    reference = browser.post("/portal/complaints", data).json()["reference"]
    assert upload(browser, f"/portal/complaints/{reference}/files", PNG, "stair.png").status_code == 201
    for person in (admin, manager):
        assert any(reference in s for s, _ in world.emails(person.email))
    team = manager.signed_in()
    assert error(team.post(f"/complaints/{reference}/status", {"status": "CLOSED", "version": 1})) == "STATUS_REFUSED"
    steps = ["UNDER_REVIEW", "IN_PROGRESS", "RESOLVED", "IN_PROGRESS", "RESOLVED", "CLOSED"]
    for status in steps:
        version = team.get(f"/complaints/{reference}").json()["version"]
        assert team.post(f"/complaints/{reference}/status", {"status": status, "version": version}).status_code == 204
    detail = browser.get(f"/portal/complaints/{reference}").json()
    assert [s["status"] for s in detail["history"]] == ["NEW", *steps]
    assert (detail["project_title"], detail["documents"][0]["title"]) == ("Test project", "stair.png")
    kinds = [
        n["params"].get("status")
        for n in browser.get("/notifications").json()["items"]
        if n["kind"] == "COMPLAINT_STATUS"
    ]
    assert kinds == steps[::-1]
    assert error(browser.post(f"/portal/complaints/{reference}/messages", {"body": "x"})) == "CONVERSATION_CLOSED"


def test_conversations_stay_between_a_client_and_those_responsible(world: World) -> None:
    owner, other = world.person("CLIENT"), world.person("CLIENT")
    manager, member, outsider = (
        world.person("PROJECT_MANAGER"),
        world.person("EMPLOYEE"),
        world.person("PROJECT_MANAGER"),
    )
    project = world.project(owner, manager, member)
    remark = (
        owner.signed_in()
        .post("/portal/complaints", {"category": "REMARK", "subject": "S", "description": "D", "project": project})
        .json()["reference"]
    )
    assert owner.signed_in().post(f"/portal/projects/{project}/messages", {"body": "Private words"}).status_code == 201
    for path in (
        f"/portal/projects/{project}/messages",
        f"/portal/complaints/{remark}/messages",
        f"/portal/complaints/{remark}",
    ):
        assert other.signed_in().get(path).status_code == 404
    assert other.signed_in().post(f"/portal/projects/{project}/messages", {"body": "x"}).status_code == 404
    assert (
        other.signed_in()
        .post("/portal/complaints", {"category": "REMARK", "subject": "S", "description": "D", "project": project})
        .status_code
        == 404
    )
    for person, code in ((manager, 200), (member, 404), (outsider, 404), (world.person("ADMIN"), 200)):
        browser = person.signed_in()
        assert browser.get(f"/projects/{project}/messages").status_code == code
        assert browser.get(f"/complaints/{remark}/messages").status_code == code
        assert (
            browser.post(f"/complaints/{remark}/status", {"status": "CLOSED", "version": 1}).status_code == 404
        ) == (code == 404)


def test_private_documents_and_drafts_stay_private(world: World) -> None:
    client, manager = world.person("CLIENT"), world.person("PROJECT_MANAGER")
    reference = world.project(client, manager)
    project = world.sql("SELECT id FROM projects WHERE reference = %s", reference)
    for title, released in (("Contract", "now()"), ("Margin sheet", "NULL")):
        world.sql(
            "INSERT INTO documents (project_id, category, title, original_name, storage_key, mime_type, size_bytes, sha256, released_to_client_at) "
            f"VALUES (%s, 'CONTRACT', %s, 'x.pdf', %s, 'application/pdf', 1, %s, {released})",
            project, title, f"none/{project}-{title[0].lower()}.pdf", b"0" * 32,
        )  # fmt: skip
        world.sql(
            "INSERT INTO project_updates (project_id, author_id, title, body, released_to_client_at) "
            f"VALUES (%s, %s, %s, 'B', {released})", project, manager.user_id, f"About: {title}",
        )  # fmt: skip
    browser = client.signed_in()
    detail = browser.get(f"/portal/projects/{reference}")
    assert [d["title"] for d in detail.json()["documents"]] == ["Contract"]
    assert [u["title"] for u in detail.json()["updates"]] == ["About: Contract"]
    assert "Margin" not in detail.text + browser.get("/portal/documents").text
    hidden = world.sql("SELECT id FROM documents WHERE title = 'Margin sheet' AND project_id = %s", project)
    assert browser.get(f"/portal/documents/{hidden}/content").status_code == 404
    shown = world.sql("SELECT id FROM documents WHERE title = 'Contract' AND project_id = %s", project)
    assert error(browser.get(f"/portal/documents/{shown}/content")) == "FILE_MISSING"
