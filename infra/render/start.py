"""Starts the demonstration on Render: the website, the API and the worker in one container (docs/12-render.md).

The first start of a new release prepares the database, because the free plan has no other moment for it. Later starts
skip that, so a sleeping service wakes up sooner. The programs that visitors reach never see the password of the owner
of the tables, nor those of the demonstration accounts.
"""

# Every command below is written in this file.
# ruff: noqa: S603

import contextlib
import json
import os
import shutil
import signal
import subprocess
import sys
import tempfile
import time
import urllib.request
from urllib.parse import quote, urlsplit

import psycopg
from psycopg import sql

ROLE = "corbel_app"
HEALTH = "http://127.0.0.1:8000/api/v1/health"
SEEDS = ("SEED_ADMIN_EMAIL", "SEED_ADMIN_PASSWORD", "SEED_CLIENT_PASSWORD")
SECRET = ("OWNER_DATABASE_URL", "APP_DATABASE_PASSWORD", *SEEDS)
CADDY = ["caddy", "run", "--config", "/etc/caddy/Caddyfile", "--adapter", "caddyfile"]
API = ["uvicorn", "app.main:create_app", "--factory", "--port", "8000", "--no-server-header"]


def need(name: str) -> str:
    value = os.environ.get(name)
    if not value:
        sys.exit(f"{name} is not set. render.yaml in the main folder shows what this service needs.")
    return value


def connect(owner: str) -> psycopg.Connection:
    for attempt in range(30):
        try:
            return psycopg.connect(owner, autocommit=True, connect_timeout=10)
        except psycopg.OperationalError as problem:
            print(f"The database does not answer yet ({attempt + 1}): {type(problem).__name__}", flush=True)
            time.sleep(4)
    sys.exit("The database did not answer. Is it running, and in the same region as this service?")


def prepare_role(database: psycopg.Connection, password: str) -> None:
    """The application signs in as corbel_app, which owns nothing and cannot change tables."""
    known = database.execute("SELECT 1 FROM pg_roles WHERE rolname = %s", [ROLE]).fetchone()
    # Only the hash travels, so the password cannot end up in the log of the database.
    hashed = database.pgconn.encrypt_password(password.encode(), ROLE.encode(), b"scram-sha-256").decode()
    order = "ALTER ROLE {} LOGIN PASSWORD {}" if known else "CREATE ROLE {} LOGIN NOINHERIT PASSWORD {}"
    try:
        database.execute(sql.SQL(order).format(sql.Identifier(ROLE), sql.Literal(hashed)))
    except psycopg.errors.InsufficientPrivilege:
        sys.exit(f"The user of this database may not create the user {ROLE}, which the application needs.")


def prepared_by(database: psycopg.Connection) -> str | None:
    """The release that last prepared this database. It is kept as the comment on the database itself."""
    query = "SELECT shobj_description(oid, 'pg_database') FROM pg_database WHERE datname = current_database()"
    return database.execute(query).fetchone()[0]


def run(command: list[str], env: dict[str, str]) -> None:
    if subprocess.run(command, env=env, check=False).returncode:
        sys.exit(f"Stopped: {' '.join(command)} did not succeed. The reason is above.")


def wait_for_api(api: subprocess.Popen[bytes]) -> None:
    for _ in range(300):
        if api.poll() is not None:
            sys.exit("The API ended while starting. The reason is above.")
        try:
            urllib.request.urlopen(HEALTH, timeout=5).close()
            return
        except OSError:
            time.sleep(1)
    sys.exit("The API did not answer within five minutes.")


def web_server() -> dict[str, str]:
    """What infra/web/Caddyfile needs behind the proxies of Render, which end the encryption and name the visitor."""
    return {
        "PATH": os.environ["PATH"],
        "HOME": tempfile.gettempdir(),
        "SITE_ADDRESS": f":{os.environ.get('PORT', '10000')}",
        "SITE_ROOT": "/site",
        "API_ADDRESS": "127.0.0.1:8000",
        "TRUSTED_PROXIES": "private_ranges",
        "CLIENT_IP_HEADER": "CF-Connecting-IP",
    }


def main() -> int:
    owner, password, address = need("OWNER_DATABASE_URL"), need("APP_DATABASE_PASSWORD"), need("RENDER_EXTERNAL_URL")
    place = urlsplit(owner)
    server = f"{place.netloc.rpartition('@')[2]}{place.path}"
    others = os.environ.get("OTHER_SITES", "").split()

    env = {name: value for name, value in os.environ.items() if name not in SECRET} | {
        "APP_ENV": "demonstration",
        "DATABASE_URL": f"postgresql+psycopg://{ROLE}:{quote(password, safe='')}@{server}",
        "PUBLIC_URL": address,
        "APP_ORIGINS": json.dumps([address, *others]),
        "FORWARDED_ALLOW_IPS": "127.0.0.1",
    }
    release = f"Prepared by {os.environ.get('RENDER_GIT_COMMIT') or 'an unnamed release'}"
    with connect(owner) as database:
        prepare_role(database, password)
        if prepared_by(database) != release:
            migrations = {"MIGRATION_DATABASE_URL": f"postgresql+psycopg://{owner.partition('://')[2]}"}
            run(["alembic", "upgrade", "head"], env | migrations)
            run([sys.executable, "-m", "app.seed"], env | {name: need(name) for name in SEEDS})
            with contextlib.suppress(psycopg.errors.InsufficientPrivilege):
                database.execute(
                    sql.SQL("COMMENT ON DATABASE {} IS {}").format(
                        sql.Identifier(database.info.dbname), sql.Literal(release)
                    )
                )
    # The free plan forgets every file when the service sleeps, while the database still knows them.
    shutil.copytree("app/seed_data/files", f"{env.get('FILES_DIR', '/data')}/seed", dirs_exist_ok=True)

    running: list[subprocess.Popen[bytes]] = []
    asked = False

    def stop(*_: object) -> None:
        nonlocal asked
        asked = True
        for program in running:
            program.terminate()

    signal.signal(signal.SIGTERM, stop)
    signal.signal(signal.SIGINT, stop)
    try:
        running.append(subprocess.Popen([*API, "--timeout-graceful-shutdown", "8"], env=env))
        # Until the website answers, Render shows its own waiting page.
        wait_for_api(running[0])
        running.append(subprocess.Popen(CADDY, env=web_server()))
        print(f"Ready: {address}", flush=True)
        # Last, because nobody waits for it.
        running.append(subprocess.Popen([sys.executable, "-m", "app.worker"], env=env))
        # If one of the three ends, all end, and Render starts the service again.
        while all(program.poll() is None for program in running):
            time.sleep(1)
        return 0 if asked else 1
    finally:
        stop()
        for program in running:
            try:
                program.wait(timeout=20)
            except subprocess.TimeoutExpired:
                program.kill()


if __name__ == "__main__":
    sys.exit(main())
