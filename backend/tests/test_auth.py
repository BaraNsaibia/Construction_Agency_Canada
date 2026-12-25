"""Registration, sign-in, links, passwords and sessions."""

import pytest
from conftest import PASSWORD, World, error

NEW = "another long phrase"


def register(world: World, email: str, password: str = PASSWORD, **more: str) -> int:
    return (
        world.visitor()
        .post("/auth/register", {"full_name": "Léa Martin", "email": email, "password": password, **more})
        .status_code
    )


def test_a_client_registers_confirms_and_signs_in(world: World) -> None:
    email = "lea@corbel.example"
    assert register(world, email, language="fr") == 202
    subject, body = world.emails(email)[0]
    assert subject == "Confirmez votre adresse courriel" and "/fr/confirmer-courriel#" in body
    browser = world.visitor()
    assert error(browser.login(email)) == "EMAIL_NOT_VERIFIED"
    token = world.link(email)
    assert (
        error(browser.post("/auth/verify-email", {"token": token, "password": "not the password"})) == "WRONG_PASSWORD"
    )
    assert browser.get("/auth/me").status_code == 401
    assert browser.post("/auth/verify-email", {"token": token, "password": PASSWORD}).status_code == 204
    me = browser.get("/auth/me").json()
    assert (me["role"], me["language"], me["email"]) == ("CLIENT", "fr", email)
    assert error(world.visitor().post("/auth/verify-email", {"token": token, "password": PASSWORD})) == "LINK_INVALID"
    assert world.visitor().login(email).status_code == 204


def test_registering_never_reveals_or_changes_an_existing_account(world: World) -> None:
    known = world.person("CLIENT")
    answers = [
        world.visitor().post("/auth/register", {"full_name": "X", "email": e, "password": NEW})
        for e in (known.email, "unknown@corbel.example")
    ]
    assert [(a.status_code, a.json()) for a in answers] == [(202, {"status": "ACCEPTED"})] * 2
    assert [subject for subject, _ in world.emails(known.email)] == ["You already have an account"]
    assert world.visitor().login(known.email, NEW).status_code == 401
    assert world.visitor().login(known.email).status_code == 204


def test_someone_elses_registration_cannot_capture_an_address(world: World) -> None:
    """A stranger registers the address first. The owner's later registration wins, and the stranger's password is dead."""
    email = "victim@corbel.example"
    register(world, email, "the stranger's phrase")
    strangers_link = world.link(email)
    register(world, email, PASSWORD)
    owners_link = world.link(email)
    assert strangers_link != owners_link
    assert (
        error(
            world.visitor().post("/auth/verify-email", {"token": strangers_link, "password": "the stranger's phrase"})
        )
        == "LINK_INVALID"
    )
    assert (
        error(world.visitor().post("/auth/verify-email", {"token": owners_link, "password": "the stranger's phrase"}))
        == "WRONG_PASSWORD"
    )
    assert world.visitor().post("/auth/verify-email", {"token": owners_link, "password": PASSWORD}).status_code == 204


def test_nobody_can_choose_their_own_role(world: World) -> None:
    for extra in ({"role": "ADMIN"}, {"role_id": 1}, {"is_active": True}):
        body = {"full_name": "X", "email": "role@corbel.example", "password": PASSWORD, **extra}
        assert error(world.visitor().post("/auth/register", body)) == "VALIDATION_FAILED"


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
    answer = world.visitor().post(
        "/auth/register", {"full_name": "X", "email": "weakling@corbel.example", "password": password}
    )
    assert answer.status_code == 422
    assert answer.json()["error"]["fields"] == [{"field": "password", "code": problem}]
    assert password not in answer.text


def test_wrong_password_and_unknown_address_look_the_same(world: World) -> None:
    person = world.person("CLIENT")
    wrong = world.visitor().login(person.email, NEW)
    unknown = world.visitor().login("nobody@corbel.example")
    assert (wrong.status_code, wrong.json()) == (unknown.status_code, unknown.json())
    assert wrong.status_code == 401


def test_unverified_or_closed_accounts_are_named_only_after_the_right_password(world: World) -> None:
    fresh, closed = world.person("CLIENT", verified=False), world.person("CLIENT")
    world.sql("UPDATE users SET is_active = false WHERE id = %s", closed.user_id)
    for person, code in ((fresh, "EMAIL_NOT_VERIFIED"), (closed, "ACCOUNT_CLOSED")):
        assert error(world.visitor().login(person.email, NEW)) == "WRONG_CREDENTIALS"
        assert error(world.visitor().login(person.email)) == code


def test_forgotten_password(world: World) -> None:
    person = world.person("CLIENT")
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


def test_links_expire_and_only_do_their_own_job(world: World) -> None:
    person = world.person("CLIENT")
    world.visitor().post("/auth/forgot-password", {"email": person.email})
    token = world.link(person.email)
    assert error(world.visitor().post("/auth/verify-email", {"token": token, "password": PASSWORD})) == "LINK_INVALID"
    world.sql("UPDATE auth_tokens SET expires_at = now() - interval '1 second' WHERE user_id = %s", person.user_id)
    assert error(world.visitor().post("/auth/reset-password", {"token": token, "password": NEW})) == "LINK_INVALID"


def test_changing_the_password_signs_out_other_devices(world: World) -> None:
    person = world.person("CLIENT")
    here, there = person.signed_in(), person.signed_in()
    wrong = here.post("/auth/change-password", {"current_password": NEW, "new_password": NEW})
    assert wrong.json()["error"]["fields"] == [{"field": "current_password", "code": "wrong_password"}]
    assert here.post("/auth/change-password", {"current_password": PASSWORD, "new_password": NEW}).status_code == 204
    assert (here.get("/auth/me").status_code, there.get("/auth/me").status_code) == (200, 401)


def test_sign_out_ends_the_session_on_the_server(world: World) -> None:
    browser = world.person("CLIENT").signed_in()
    token = browser.http.cookies["session"]
    assert browser.post("/auth/logout").status_code == 204
    browser.http.cookies.set("session", token)
    assert browser.get("/auth/me").status_code == 401


def test_sessions_are_listed_and_ended_only_by_their_owner(world: World) -> None:
    person, other = world.person("CLIENT"), world.person("CLIENT").signed_in()
    here, there = person.signed_in(), person.signed_in()
    listed = here.get("/auth/sessions").json()
    assert len(listed) == 2 and sum(s["is_current"] for s in listed) == 1
    remote = next(s["id"] for s in listed if not s["is_current"])
    assert other.call("DELETE", f"/auth/sessions/{remote}").status_code == 404
    assert there.get("/auth/me").status_code == 200
    assert here.call("DELETE", f"/auth/sessions/{remote}").status_code == 204
    assert there.get("/auth/me").status_code == 401


@pytest.mark.parametrize(("role", "idle"), [("CLIENT", "7 days"), ("ADMIN", "12 hours")])
def test_sessions_end_when_idle_or_too_old(world: World, role: str, idle: str) -> None:
    person = world.person(role)
    browser = person.signed_in()
    set_seen = f"UPDATE sessions SET last_seen_at = now() - interval '{idle}' + %s::interval WHERE user_id = %s"
    world.sql(set_seen, "5 minutes", person.user_id)
    assert browser.get("/auth/me").status_code == 200
    world.sql(set_seen, "-1 minute", person.user_id)
    assert browser.get("/auth/me").status_code == 401
    browser = person.signed_in()
    world.sql("UPDATE sessions SET expires_at = now() WHERE user_id = %s", person.user_id)
    assert browser.get("/auth/me").status_code == 401


def test_secrets_are_stored_only_as_hashes(world: World) -> None:
    person = world.person("CLIENT")
    browser = person.signed_in()
    world.visitor().post("/auth/forgot-password", {"email": person.email})
    token, session = world.link(person.email), browser.http.cookies["session"]
    for secret in (token, session, PASSWORD):
        for table in ("sessions", "auth_tokens", "users", "activity_logs", "jobs.procrastinate_jobs"):
            assert world.sql(f"SELECT count(*) FROM {table} t WHERE t::text LIKE %s", f"%{secret}%") == 0, table


def test_the_cookie_cannot_be_read_by_scripts(world: World) -> None:
    cookie = world.visitor().login(world.person("CLIENT").email).headers["set-cookie"]
    assert "HttpOnly" in cookie and "SameSite=lax" in cookie and "Path=/" in cookie


def test_repeated_sign_in_attempts_are_stopped(world: World) -> None:
    person, attacker = world.person("CLIENT"), world.visitor()
    codes = [attacker.login(person.email, NEW).status_code for _ in range(11)]
    assert codes == [401] * 10 + [429]
    stopped = attacker.login(person.email)
    assert stopped.status_code == 429 and 0 < int(stopped.headers["retry-after"]) <= 900
    # The owner, elsewhere, is not locked out by someone else's attempts.
    assert world.visitor().login(person.email).status_code == 204
    assert world.sql("SELECT count(*) FROM rate_limit_counters WHERE key LIKE %s", f"%{person.email}%") == 0


def test_earlier_website_requests_join_the_account_once_the_address_is_proven(world: World) -> None:
    email = "earlier@corbel.example"
    service = world.sql("INSERT INTO services (code, name_en, name_fr) VALUES ('earlier', 'E', 'E') RETURNING id")
    for address in (email, "someoneelse@corbel.example"):
        world.sql(
            "INSERT INTO service_requests (service_id, contact_name, contact_email, location, description) VALUES (%s, 'L', %s, 'Laval', 'A garage')",
            service,
            address,
        )
    register(world, email)
    assert (
        world.sql("SELECT count(*) FROM service_requests WHERE client_id IS NOT NULL AND service_id = %s", service) == 0
    )
    browser = world.visitor()
    browser.post("/auth/verify-email", {"token": world.link(email), "password": PASSWORD})
    assert [r["location"] for r in browser.get("/portal/requests").json()] == ["Laval"]


def test_profile(world: World) -> None:
    client, staff = world.person("CLIENT").signed_in(), world.person("EMPLOYEE").signed_in()
    changed = client.call(
        "PATCH", "/auth/me", json={"full_name": "  New Name ", "phone": "+1 514-555-0100", "company_name": "Maison Roy"}
    ).json()
    assert (changed["full_name"], changed["company_name"]) == ("New Name", "Maison Roy")
    assert client.call("PATCH", "/auth/me", json={"phone": None}).json()["phone"] is None
    for body in (
        {"email": "new@corbel.example"},
        {"role": "ADMIN"},
        {"full_name": None},
        {"full_name": "a\nb"},
        {"phone": "call me"},
    ):
        assert client.call("PATCH", "/auth/me", json=body).status_code == 422, body
    assert staff.call("PATCH", "/auth/me", json={"company_name": "X"}).status_code == 422


def test_a_reset_beats_a_sign_in_that_is_still_being_checked(world: World, monkeypatch: pytest.MonkeyPatch) -> None:
    from app.modules.auth import service

    person, check = world.person("CLIENT"), service.verify_password

    async def slow(stored: str | None, password: str) -> bool:
        correct = await check(stored, password)
        world.sql("UPDATE users SET password_hash = '$argon2id$changed' WHERE id = %s", person.user_id)
        return correct

    monkeypatch.setattr(service, "verify_password", slow)
    assert error(world.visitor().login(person.email)) == "WRONG_CREDENTIALS"
    assert world.sql("SELECT count(*) FROM sessions WHERE user_id = %s", person.user_id) == 0


def test_account_events_are_logged(world: World) -> None:
    person = world.person("CLIENT")
    world.visitor().login(person.email, NEW)
    person.signed_in().post("/auth/logout")
    logged = world.sql("SELECT array_agg(action ORDER BY id) FROM activity_logs WHERE user_id = %s", person.user_id)
    assert logged == ["session.refused", "session.opened", "session.closed"]
