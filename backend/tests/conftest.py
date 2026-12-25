"""Tests run against a real PostgreSQL, in a database created for the run. Start it with:

docker compose -f compose.test.yaml up -d --wait db
"""

import asyncio
import os
import re
import sys
import tempfile
from collections.abc import Iterator
from itertools import count
from pathlib import Path
from typing import Any

import httpx
import psycopg
import pytest

SERVER = "127.0.0.1:5434"
OWNER, APP = f"corbel_owner:test-owner@{SERVER}", f"corbel_app:test-app@{SERVER}"
DATABASE, SITE = "corbel_pytest", "http://localhost:4173"
os.environ.update(
    APP_ENV="test",
    DATABASE_URL=f"postgresql+psycopg://{APP}/{DATABASE}",
    MIGRATION_DATABASE_URL=f"postgresql+psycopg://{OWNER}/{DATABASE}",
    APP_ORIGINS=f'["{SITE}"]',
    PUBLIC_URL=SITE,
    COOKIE_SECURE="false",
    SMTP_HOST="nowhere.invalid",
    SMTP_TLS="none",
    MAIL_FROM="Corbel <no-reply@corbel.example>",
    FILES_DIR=tempfile.mkdtemp(prefix="corbel-files-"),
)

from alembic import command  # noqa: E402
from alembic.config import Config  # noqa: E402

PASSWORD = "correct horse battery"
TEST_FILES = Path(__file__).parent


def alembic_config(database: str) -> Config:
    config = Config(TEST_FILES.parent / "alembic.ini")
    config.set_main_option("sqlalchemy.url", f"postgresql+psycopg://{OWNER}/{database}")
    return config


def new_database(name: str) -> None:
    with psycopg.connect(f"postgresql://{OWNER}/postgres", autocommit=True) as c:
        c.execute(f"DROP DATABASE IF EXISTS {name} WITH (FORCE)")
        c.execute(f"CREATE DATABASE {name}")


@pytest.fixture(scope="session")
def database() -> str:
    new_database(DATABASE)
    command.upgrade(alembic_config(DATABASE), "head")
    return DATABASE


@pytest.fixture
def owner(database: str) -> Iterator[psycopg.Connection]:
    """Direct access as the table owner. Nothing is kept."""
    with psycopg.connect(f"postgresql://{OWNER}/{database}") as c:
        yield c
        c.rollback()


@pytest.fixture(scope="session")
def loop() -> Iterator[asyncio.AbstractEventLoop]:
    # psycopg cannot use the default event loop of Windows.
    made = asyncio.SelectorEventLoop() if sys.platform == "win32" else asyncio.new_event_loop()
    yield made
    made.close()


class World:
    """People and records for one test, plus the emails sent during it."""

    _numbers = count(1)

    def __init__(self, loop: asyncio.AbstractEventLoop, app: Any, outbox: list[tuple[str, str, str]]):
        self.loop, self.app, self.outbox = loop, app, outbox

    def sql(self, query: str, *values: Any) -> Any:
        """Runs one statement and returns the first value, if there is one."""
        with psycopg.connect(f"postgresql://{OWNER}/{DATABASE}", autocommit=True) as c:
            cursor = c.execute(query, values)
            row = cursor.fetchone() if cursor.description else None
        return row[0] if row else None

    def visitor(self, ip: str | None = None) -> "Browser":
        n = next(self._numbers)
        return Browser(self, ip or f"10.{n >> 16 & 255}.{n >> 8 & 255}.{n & 255}")

    def person(self, role: str, **columns: Any) -> "Person":
        from app.core.security import _hasher

        n = next(self._numbers)
        email = columns.pop("email", f"person{n}@corbel.example")
        verified = columns.pop("verified", True)
        user = self.sql(
            "INSERT INTO users (role_id, email, full_name, password_hash, email_verified_at) "
            "SELECT id, %s, %s, %s, CASE WHEN %s THEN now() END FROM roles WHERE code = %s RETURNING id",
            email, f"Person {n}", _hasher.hash(PASSWORD), verified, role,
        )  # fmt: skip
        if role == "CLIENT":
            profile = self.sql("INSERT INTO clients (user_id) VALUES (%s) RETURNING id", user)
        else:
            profile = self.sql("INSERT INTO employees (user_id, job_title) VALUES (%s, 'Tester') RETURNING id", user)
        return Person(self, user, profile, email)

    def project(
        self, client: "Person | None" = None, manager: "Person | None" = None, member: "Person | None" = None
    ) -> str:
        project = self.sql(
            "INSERT INTO projects (client_id, title, category, location, status, budget) "
            "VALUES (%s, 'Test project', 'house', 'Ottawa', 'IN_PROGRESS', 500000) RETURNING id",
            client and client.profile_id,
        )
        for person, role in ((manager, "MANAGER"), (member, "MEMBER")):
            if person:
                self.sql(
                    "INSERT INTO project_members (project_id, employee_id, role) VALUES (%s, %s, %s)",
                    project,
                    person.profile_id,
                    role,
                )
        return self.sql("SELECT reference FROM projects WHERE id = %s", project)

    def request(self, client: "Person | None" = None, manager: "Person | None" = None, status: str = "NEW") -> str:
        """A request as if it had been sent earlier."""
        reference = self.sql(
            "INSERT INTO service_requests (client_id, manager_id, service_id, contact_name, contact_email, location, description, status) "
            "SELECT %s, %s, id, 'Ana Roy', %s, 'Laval', 'A garage', %s FROM services WHERE code = %s RETURNING reference",
            client and client.profile_id, manager and manager.profile_id, client.email if client else "ana@corbel.example",
            status, self.service(),
        )  # fmt: skip
        self.sql(
            "INSERT INTO request_status_history (request_id, to_status) SELECT id, status FROM service_requests WHERE reference = %s",
            reference,
        )
        return reference

    def service(self) -> str:
        code = "service-" + "".join(chr(97 + int(d)) for d in str(next(self._numbers)))
        self.sql("INSERT INTO services (code, name_en, name_fr) VALUES (%s, 'S', 'S')", code)
        return code

    def together(self, *calls: Any) -> list[httpx.Response]:
        """Sends several requests at the same moment."""

        async def send() -> list[httpx.Response]:
            return await asyncio.gather(*(b.http.request("POST", path, json=body) for b, path, body in calls))

        return self.loop.run_until_complete(send())

    def run_jobs(self) -> None:
        from app.worker.queue import queue

        async def work() -> None:
            async with queue.open_async():
                await queue.run_worker_async(wait=False, install_signal_handlers=False, listen_notify=False)

        self.loop.run_until_complete(work())

    def emails(self, to: str) -> list[tuple[str, str]]:
        self.run_jobs()
        return [(subject, body) for address, subject, body in self.outbox if address == to]

    def link(self, to: str) -> str:
        """The token in the last email sent to this address."""
        found = re.findall(r"#([\w-]{43})", self.emails(to)[-1][1])
        return found[0]


class Browser:
    """One visitor with their own cookies and address."""

    def __init__(self, world: World, ip: str):
        self.world = world
        self.http = httpx.AsyncClient(
            transport=httpx.ASGITransport(world.app, raise_app_exceptions=False, client=(ip, 50000)),
            base_url="http://localhost:4173/api/v1",
            headers={"Origin": SITE, "X-Corbel-Request": "1"},
        )

    def call(self, method: str, path: str, **options: Any) -> httpx.Response:
        return self.world.loop.run_until_complete(self.http.request(method, path, **options))

    def get(self, path: str, **options: Any) -> httpx.Response:
        return self.call("GET", path, **options)

    def post(self, path: str, json: Any = None, **options: Any) -> httpx.Response:
        return self.call("POST", path, json=json, **options)

    def patch(self, path: str, json: Any = None) -> httpx.Response:
        return self.call("PATCH", path, json=json)

    def delete(self, path: str) -> httpx.Response:
        return self.call("DELETE", path)

    def login(self, email: str, password: str = PASSWORD) -> httpx.Response:
        return self.post("/auth/login", {"email": email, "password": password})


class Person:
    def __init__(self, world: World, user_id: int, profile_id: int, email: str):
        self.world, self.user_id, self.profile_id, self.email = world, user_id, profile_id, email

    def signed_in(self) -> Browser:
        browser = self.world.visitor()
        assert browser.login(self.email).status_code == 204
        return browser


@pytest.fixture
def world(database: str, loop: asyncio.AbstractEventLoop, monkeypatch: pytest.MonkeyPatch) -> World:
    from app.main import create_app
    from app.worker import tasks

    outbox: list[tuple[str, str, str]] = []

    async def capture(to: str, subject: str, body: str) -> None:
        outbox.append((to, subject, body))

    monkeypatch.setattr(tasks, "send_email", capture)
    return World(loop, create_app(), outbox)


@pytest.fixture
def script(monkeypatch: pytest.MonkeyPatch) -> Any:
    """Claude's side of a conversation, reply by reply."""
    from talk import scripted

    return scripted(monkeypatch)


def error(response: httpx.Response) -> str:
    return response.json()["error"]["code"]
