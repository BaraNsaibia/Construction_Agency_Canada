"""Accounts managed by an administrator, the activity log and production settings."""

import pytest
from conftest import PASSWORD, World, error
from pydantic import ValidationError

from app.core.config import Settings

INVITE = {"full_name": "Noah Gagnon", "role": "EMPLOYEE", "job_title": "Carpenter"}


def test_inviting_an_employee(world: World) -> None:
    admin, email = world.person("ADMIN").signed_in(), "noah@corbel.example"
    made = admin.post("/users", INVITE | {"email": email})
    assert made.status_code == 201 and made.json()["is_open"] is False
    assert error(admin.post("/users", INVITE | {"email": email.upper()})) == "EMAIL_IN_USE"
    assert world.visitor().login(email).status_code == 401
    subject, body = world.emails(email)[0]
    assert subject == "Your Corbel staff account" and PASSWORD not in body
    visitor = world.visitor()
    assert visitor.post("/auth/reset-password", {"token": world.link(email), "password": PASSWORD}).status_code == 204
    assert visitor.login(email).status_code == 204
    assert visitor.get("/auth/me").json()["role"] == "EMPLOYEE"


def test_an_administrator_cannot_create_a_client_or_hide_an_invalid_role(world: World) -> None:
    admin = world.person("ADMIN").signed_in()
    for role in ("CLIENT", "OWNER"):
        assert admin.post("/users", INVITE | {"email": "x@corbel.example", "role": role}).status_code == 422


def test_deactivating_ends_access_at_once_and_can_be_undone(world: World) -> None:
    admin, person = world.person("ADMIN").signed_in(), world.person("EMPLOYEE")
    browser = person.signed_in()
    assert admin.post(f"/users/{person.user_id}/deactivate").json()["is_active"] is False
    assert browser.get("/auth/me").status_code == 401
    assert error(browser.login(person.email)) == "ACCOUNT_CLOSED"
    admin.post(f"/users/{person.user_id}/activate")
    assert browser.login(person.email).status_code == 204


def test_changing_a_role_signs_the_person_out(world: World) -> None:
    admin, person, client = world.person("ADMIN").signed_in(), world.person("EMPLOYEE"), world.person("CLIENT")
    browser = person.signed_in()
    assert admin.post(f"/users/{person.user_id}/role", {"role": "PROJECT_MANAGER"}).json()["role"] == "PROJECT_MANAGER"
    assert browser.get("/auth/me").status_code == 401
    assert error(admin.post(f"/users/{client.user_id}/role", {"role": "ADMIN"})) == "CLIENT_ACCOUNT"


def test_the_last_administrator_cannot_leave(world: World) -> None:
    world.sql("UPDATE users SET is_active = false WHERE role_id = 1")
    person = world.person("ADMIN")
    admin = person.signed_in()
    assert error(admin.post(f"/users/{person.user_id}/deactivate")) == "LAST_ADMINISTRATOR"
    assert error(admin.post(f"/users/{person.user_id}/role", {"role": "EMPLOYEE"})) == "LAST_ADMINISTRATOR"
    world.person("ADMIN")
    assert admin.post(f"/users/{person.user_id}/deactivate").status_code == 200


def test_user_list_searches_filters_and_pages(world: World) -> None:
    admin = world.person("ADMIN").signed_in()
    for i in range(3):
        world.person("CLIENT", email=f"findme{i}_x@corbel.example")
    page = admin.get("/users", params={"q": "findme", "page_size": 2}).json()
    assert (len(page["items"]), page["total"]) == (2, 3)
    assert len(admin.get("/users", params={"q": "findme", "page_size": 2, "page": 2}).json()["items"]) == 1
    assert admin.get("/users", params={"q": "findme%x"}).json()["total"] == 0
    assert admin.get("/users", params={"q": "' OR 1=1 --"}).json()["total"] == 0
    assert admin.get("/users", params={"q": "findme", "role": "ADMIN"}).json()["total"] == 0
    assert admin.get("/users", params={"page_size": 1000}).status_code == 422
    assert "password" not in admin.get("/users").text


def test_the_activity_log_names_who_did_what(world: World) -> None:
    boss, person = world.person("ADMIN"), world.person("EMPLOYEE")
    admin = boss.signed_in()
    admin.post(f"/users/{person.user_id}/deactivate")
    entry = admin.get("/activity", params={"action": "account.deactivated"}).json()["items"][0]
    assert entry["entity_id"] == person.user_id
    assert entry["user_name"] == world.sql("SELECT full_name FROM users WHERE id = %s", boss.user_id)


def test_production_refuses_unsafe_settings() -> None:
    safe = {
        "app_env": "production", "database_url": "postgresql+psycopg://x", "app_origins": ["https://a.ca"], "public_url": "https://a.ca",
        "cookie_secure": True, "smtp_host": "mail.a.ca", "smtp_tls": "tls", "mail_from": "a@a.ca",
    }  # fmt: skip
    assert Settings(**safe).cookie_name == "__Host-session"
    for unsafe in (
        {"cookie_secure": False},
        {"smtp_tls": "none"},
        {"public_url": "http://a.ca"},
        {"app_origins": ["http://localhost:5173"]},
        {"mail_from": "no-reply@corbel.example"},
        {"smtp_host": ""},
    ):
        with pytest.raises(ValidationError, match="unsafe production settings"):
            Settings(**(safe | unsafe))


def test_a_demonstration_is_as_careful_as_production_but_needs_no_mail_service() -> None:
    shown = {
        "app_env": "demonstration", "database_url": "postgresql+psycopg://x", "app_origins": ["https://a.ca"],
        "public_url": "https://a.ca", "cookie_secure": True, "smtp_host": "", "mail_from": "",
    }  # fmt: skip
    settings = Settings(**shown)
    assert settings.is_online and not settings.sends_email
    for unsafe in (
        {"cookie_secure": False},
        {"public_url": "http://a.ca"},
        {"smtp_host": "mail.a.ca", "smtp_tls": "none"},
    ):
        with pytest.raises(ValidationError, match="unsafe demonstration settings"):
            Settings(**(shown | unsafe))
    with pytest.raises(ValidationError, match="SMTP_HOST is missing"):
        Settings(**(shown | {"app_env": "development"}))


def test_without_a_mail_service_nothing_pretends_to_send(world: World, monkeypatch: pytest.MonkeyPatch) -> None:
    from app.core.config import get_settings
    from app.worker.mailer import send_email

    monkeypatch.setattr(get_settings(), "smtp_host", "")
    visitor, admin = world.visitor(), world.person("ADMIN").signed_in()
    known = world.sql("SELECT count(*) FROM users")
    new = {"full_name": "New Person", "email": "nobody.here@corbel.example"}
    for refused in (
        visitor.post("/auth/register", new | {"password": PASSWORD, "language": "en"}),
        visitor.post("/auth/forgot-password", {"email": new["email"]}),
        admin.post("/users", new | {"role": "EMPLOYEE", "job_title": "Carpenter", "language": "en"}),
    ):
        assert (refused.status_code, error(refused)) == (503, "NO_EMAIL")
    assert world.sql("SELECT count(*) FROM users") == known
    assert visitor.get("/public/site").json()["sends_email"] is False
    # A notice in the account still arrives. Only its email is left out, and the job does not fail for it.
    world.loop.run_until_complete(send_email("a@corbel.example", "Subject", "Text"))


def test_the_first_administrator_of_a_new_installation(
    world: World, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    from app import first_admin

    def run(name: str, email: str) -> tuple[int, str]:
        monkeypatch.setattr("sys.argv", ["first_admin", "--name", name, "--email", email])
        return world.loop.run_until_complete(first_admin.main()), capsys.readouterr().out

    world.sql("UPDATE users SET is_active = false WHERE role_id = 1")
    client = world.person("CLIENT")
    assert run("Ada Roy", "no-address")[0] == 1
    assert run("Ada Roy", client.email)[0] == 1
    assert run("Ada Roy", "ada@corbel.example")[0] == 0
    # A lost email is no dead end, and it makes no second account.
    code, words = run("Ada Roy", "Ada@corbel.example")
    assert code == 0 and "again" in words
    assert world.sql("SELECT count(*) FROM users WHERE lower(email) = 'ada@corbel.example'") == 1
    assert len(world.emails("ada@corbel.example")) == 2
    visitor = world.visitor()
    token = world.link("ada@corbel.example")
    assert token not in words
    assert visitor.post("/auth/reset-password", {"token": token, "password": PASSWORD}).status_code == 204
    assert visitor.login("ada@corbel.example").status_code == 204
    assert visitor.get("/auth/me").json()["role"] == "ADMIN"
    # From here on accounts are made in the application, where the log says by whom.
    code, words = run("Eve", "eve@corbel.example")
    assert code == 1 and "already" in words
    assert world.sql("SELECT count(*) FROM users WHERE email = 'eve@corbel.example'") == 0


def test_seeding(world: World, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    from app import seed
    from app.core.config import get_settings

    for name, value in {
        "SEED_ADMIN_EMAIL": "boss@corbel.example",
        "SEED_ADMIN_PASSWORD": PASSWORD,
        "SEED_CLIENT_PASSWORD": PASSWORD,
    }.items():
        monkeypatch.setenv(name, value)
    monkeypatch.setattr(get_settings(), "app_env", "production")
    assert world.loop.run_until_complete(seed.main()) == 1
    monkeypatch.setattr(get_settings(), "app_env", "test")
    assert world.loop.run_until_complete(seed.main()) == 0
    assert PASSWORD not in capsys.readouterr().out
    assert (
        world.sql("SELECT count(*) FROM users WHERE email LIKE %s AND NOT is_demonstration", "client@corbel.example")
        == 0
    )
    assert world.sql("SELECT array_agg(DISTINCT status ORDER BY status) FROM component_status") == [
        "BLOCKED",
        "COMPLETED",
        "DELAYED",
        "IN_PROGRESS",
        "NOT_LINKED",
        "NOT_STARTED",
    ]
    browser = world.visitor()
    browser.login("client@corbel.example")
    assert [p["title"] for p in browser.get("/portal/projects").json()] == ["Hillcrest House"]
    project = browser.get("/portal/projects").json()[0]["reference"]
    detail = browser.get(f"/portal/projects/{project}").json()
    assert [level["level"] for level in detail["levels"]] == list(range(-1, 4)) and len(detail["updates"]) == 3
    documents = browser.get("/portal/documents").json()
    assert len(documents) == 6
    for d in documents:
        assert len(browser.get(f"/portal/documents/{d['id']}/content").content) == d["size_bytes"]
    assert {r["status"] for r in browser.get("/portal/reservations").json()} == {"COMPLETED", "CONFIRMED", "PENDING"}
    assert [t["unread"] for t in browser.get("/portal/messages").json()] == [True, False, False]
    site = world.visitor().get("/public/site").json()
    ratings = {p["slug"]: p["rating"] for p in site["projects"]}
    assert ratings["hillcrest"] is None and ratings["orchard"]["name"] == "Helen W."
    assert all(r is None or r["is_demonstration"] for r in ratings.values())
    people = world.sql("SELECT count(*) FROM users")
    world.loop.run_until_complete(seed.main())
    assert "Nothing was changed" in capsys.readouterr().out and world.sql("SELECT count(*) FROM users") == people
