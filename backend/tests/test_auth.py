"""Sign-in, links, passwords and sessions of the administrators."""

import pytest
from conftest import PASSWORD, World, error

NEW = "another long phrase"


@pytest.mark.parametrize(
    ("password", "problem"),
    [
        ("tiny one", "password_too_short"),
        ("x" * 129, "password_too_long"),
        ("aaaaaaaaaaaaaa", "password_too_common"),
        ("Password1234", "password_too_common"),
        ("my weakling rules", "password_contains_email"),
    ],
)
def test_weak_passwords_are_refused_without_repeating_them(world: World, password: str, problem: str) -> None:
    person = world.person(email=f"weakling@n{len(password)}.corbel.example")
    answer = person.signed_in().post("/auth/change-password", {"current_password": PASSWORD, "new_password": password})
    assert answer.status_code == 422
    assert answer.json()["error"]["fields"] == [{"field": "new_password", "code": problem}]
    assert password not in answer.text


def test_wrong_password_and_unknown_address_look_the_same(world: World) -> None:
    person = world.person()
    wrong = world.visitor().login(person.email, NEW)
    unknown = world.visitor().login("nobody@corbel.example")
    assert (wrong.status_code, wrong.json()) == (unknown.status_code, unknown.json())
    assert wrong.status_code == 401


def test_a_closed_account_is_named_only_after_the_right_password(world: World) -> None:
    closed = world.person()
    world.sql("UPDATE users SET is_active = false WHERE id = %s", closed.user_id)
    assert error(world.visitor().login(closed.email, NEW)) == "WRONG_CREDENTIALS"
    assert error(world.visitor().login(closed.email)) == "ACCOUNT_CLOSED"


@pytest.mark.parametrize("role", ["CLIENT", "EMPLOYEE", "PROJECT_MANAGER"])
def test_only_administrators_can_sign_in(world: World, role: str) -> None:
    """Accounts from the time of the client portal stay in the database. None of them opens anything."""
    person = world.person(role)
    refused, unknown = world.visitor().login(person.email), world.visitor().login("nobody3@corbel.example")
    assert (refused.status_code, refused.json()) == (unknown.status_code, unknown.json())
    # A session or a link from that time is worth nothing either.
    browser, secret = world.visitor(), "a" * 43
    digest = "INSERT INTO {} (user_id, {} expires_at, token_hash) VALUES (%s, {} now() + interval '1 day', sha256(%s))"
    world.sql(digest.format("sessions", "", ""), person.user_id, secret.encode())
    browser.http.cookies.set("session", secret)
    assert browser.get("/auth/me").status_code == browser.get("/inbox").status_code == 401
    world.sql(digest.format("auth_tokens", "purpose,", "'RESET_PASSWORD',"), person.user_id, secret.encode())
    assert error(world.visitor().post("/auth/reset-password", {"token": secret, "password": NEW})) == "LINK_INVALID"
    assert world.visitor().post("/auth/forgot-password", {"email": person.email}).status_code == 202
    assert world.emails(person.email) == []
    world.sql("DELETE FROM auth_tokens WHERE user_id = %s", person.user_id)
    world.sql("DELETE FROM sessions WHERE user_id = %s", person.user_id)


def test_forgotten_password(world: World) -> None:
    person = world.person()
    old = person.signed_in()
    assert (
        world.visitor().post("/auth/forgot-password", {"email": person.email}).json()
        == world.visitor().post("/auth/forgot-password", {"email": "nobody2@corbel.example"}).json()
    )
    token, visitor = world.link(person.email), world.visitor()
    assert error(visitor.post("/auth/reset-password", {"token": token, "password": "short"})) == "VALIDATION_FAILED"
    assert visitor.post("/auth/reset-password", {"token": token, "password": NEW}).status_code == 204
    assert error(visitor.post("/auth/reset-password", {"token": token, "password": NEW})) == "LINK_INVALID"
    assert old.get("/auth/me").status_code == 401
    assert visitor.login(person.email).status_code == 401
    assert visitor.login(person.email, NEW).status_code == 204
    assert world.emails(person.email)[-1][0] == "Your password was changed"


def test_links_expire(world: World) -> None:
    person = world.person()
    world.visitor().post("/auth/forgot-password", {"email": person.email})
    token = world.link(person.email)
    world.sql("UPDATE auth_tokens SET expires_at = now() - interval '1 second' WHERE user_id = %s", person.user_id)
    assert error(world.visitor().post("/auth/reset-password", {"token": token, "password": NEW})) == "LINK_INVALID"


def test_changing_the_password_signs_out_other_devices(world: World) -> None:
    person = world.person()
    here, there = person.signed_in(), person.signed_in()
    wrong = here.post("/auth/change-password", {"current_password": NEW, "new_password": NEW})
    assert wrong.json()["error"]["fields"] == [{"field": "current_password", "code": "wrong_password"}]
    assert here.post("/auth/change-password", {"current_password": PASSWORD, "new_password": NEW}).status_code == 204
    assert (here.get("/auth/me").status_code, there.get("/auth/me").status_code) == (200, 401)


def test_sign_out_ends_the_session_on_the_server(world: World) -> None:
    browser = world.person().signed_in()
    token = browser.http.cookies["session"]
    assert browser.post("/auth/logout").status_code == 204
    browser.http.cookies.set("session", token)
    assert browser.get("/auth/me").status_code == 401


def test_sessions_end_when_idle_or_too_old(world: World) -> None:
    person = world.person()
    browser = person.signed_in()
    set_seen = "UPDATE sessions SET last_seen_at = now() - interval '12 hours' + %s::interval WHERE user_id = %s"
    world.sql(set_seen, "5 minutes", person.user_id)
    assert browser.get("/auth/me").status_code == 200
    world.sql(set_seen, "-1 minute", person.user_id)
    assert browser.get("/auth/me").status_code == 401
    browser = person.signed_in()
    world.sql("UPDATE sessions SET expires_at = now() WHERE user_id = %s", person.user_id)
    assert browser.get("/auth/me").status_code == 401


def test_secrets_are_stored_only_as_hashes(world: World) -> None:
    person = world.person()
    browser = person.signed_in()
    world.visitor().post("/auth/forgot-password", {"email": person.email})
    token, session = world.link(person.email), browser.http.cookies["session"]
    for secret in (token, session, PASSWORD):
        for table in ("sessions", "auth_tokens", "users", "activity_logs", "jobs.procrastinate_jobs"):
            assert world.sql(f"SELECT count(*) FROM {table} t WHERE t::text LIKE %s", f"%{secret}%") == 0, table


def test_the_cookie_cannot_be_read_by_scripts(world: World) -> None:
    cookie = world.visitor().login(world.person().email).headers["set-cookie"]
    assert "HttpOnly" in cookie and "SameSite=lax" in cookie and "Path=/" in cookie


def test_repeated_sign_in_attempts_are_stopped(world: World) -> None:
    person, attacker = world.person(), world.visitor()
    codes = [attacker.login(person.email, NEW).status_code for _ in range(11)]
    assert codes == [401] * 10 + [429]
    stopped = attacker.login(person.email)
    assert stopped.status_code == 429 and 0 < int(stopped.headers["retry-after"]) <= 900
    # The owner, elsewhere, is not locked out by someone else's attempts.
    assert world.visitor().login(person.email).status_code == 204
    assert world.sql("SELECT count(*) FROM rate_limit_counters WHERE key LIKE %s", f"%{person.email}%") == 0


def test_a_reset_beats_a_sign_in_that_is_still_being_checked(world: World, monkeypatch: pytest.MonkeyPatch) -> None:
    from app.modules.auth import service

    person, check = world.person(), service.verify_password

    async def slow(stored: str | None, password: str) -> bool:
        correct = await check(stored, password)
        world.sql("UPDATE users SET password_hash = '$argon2id$changed' WHERE id = %s", person.user_id)
        return correct

    monkeypatch.setattr(service, "verify_password", slow)
    assert error(world.visitor().login(person.email)) == "WRONG_CREDENTIALS"
    assert world.sql("SELECT count(*) FROM sessions WHERE user_id = %s", person.user_id) == 0


def test_account_events_are_logged(world: World) -> None:
    person = world.person()
    world.visitor().login(person.email, NEW)
    person.signed_in().post("/auth/logout")
    logged = world.sql("SELECT array_agg(action ORDER BY id) FROM activity_logs WHERE user_id = %s", person.user_id)
    assert logged == ["session.refused", "session.opened", "session.closed"]


def test_the_first_administrator_is_invited_and_chooses_a_password(world: World) -> None:
    from app.core.db import get_sessionmaker
    from app.first_admin import Invitation, invite

    async def ask(email: str) -> tuple[bool, str]:
        async with get_sessionmaker()() as db:
            return await invite(db, Invitation(full_name="Ada Roy", email=email, language="fr"))

    email = "ada@corbel.example"
    assert world.loop.run_until_complete(ask(email))[0]
    subject, body = world.emails(email)[0]
    assert subject == "Votre compte d’administration Corbel" and "/fr/nouveau-mot-de-passe#" in body  # noqa: RUF001
    assert world.visitor().login(email).status_code == 401
    # Asked again before the account is opened, the invitation is only sent again.
    assert world.loop.run_until_complete(ask(email))[0]
    token = world.link(email)
    assert world.visitor().post("/auth/reset-password", {"token": token, "password": PASSWORD}).status_code == 204
    browser = world.visitor()
    assert browser.login(email).status_code == 204
    me = browser.get("/auth/me").json()
    assert me == {"full_name": "Ada Roy", "email": email, "language": "fr", "is_demonstration": False}
    assert not world.loop.run_until_complete(ask(email))[0]
    assert not world.loop.run_until_complete(ask(world.person("CLIENT").email))[0]
