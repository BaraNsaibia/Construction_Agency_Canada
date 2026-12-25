"""The schema can be built, removed and rebuilt, and every relationship is sound."""

import psycopg
import pytest
from alembic import command
from conftest import APP, DATABASE, OWNER, alembic_config, new_database

import app.modules  # noqa: F401
from app.core.db import Base

TABLES = "SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> 'alembic_version'"


def test_migrations_run_up_down_and_up_again() -> None:
    new_database("corbel_updown")
    config = alembic_config("corbel_updown")
    with psycopg.connect(f"postgresql://{OWNER}/corbel_updown", autocommit=True) as c:
        for _ in range(2):
            command.upgrade(config, "head")
            assert c.execute(f"SELECT count(*) FROM ({TABLES})").fetchone() == (43,)
            command.downgrade(config, "base")
            left = """
                SELECT relname::text FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relname NOT LIKE 'alembic%'
                UNION ALL SELECT proname FROM pg_proc WHERE pronamespace = 'public'::regnamespace
                UNION ALL SELECT nspname FROM pg_namespace WHERE nspname = 'jobs'
            """
            assert c.execute(left).fetchall() == []


def test_every_foreign_key_is_indexed(owner: psycopg.Connection) -> None:
    # Except links to users that only say who did something: accounts are deactivated, never deleted.
    missing = owner.execute("""
        SELECT conrelid::regclass::text || ' (' || conname || ')' FROM pg_constraint k
        WHERE contype = 'f' AND confrelid <> 'users'::regclass AND connamespace = 'public'::regnamespace AND NOT EXISTS (
          SELECT 1 FROM pg_index i WHERE i.indrelid = k.conrelid AND i.indkey[0] = ANY (k.conkey))
    """).fetchall()
    assert [name for (name,) in missing] == []


def test_every_table_records_when_rows_were_created(owner: psycopg.Connection) -> None:
    query = f"SELECT array_agg(t.tablename::text) FROM ({TABLES}) t WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns c WHERE c.table_name = t.tablename AND column_name = 'created_at')"
    assert owner.execute(query).fetchone() == (None,)


def test_models_match_the_database(owner: psycopg.Connection) -> None:
    query = "SELECT table_name, column_name, is_nullable = 'YES', udt_name FROM information_schema.columns WHERE table_schema = 'public'"
    actual = {(t, c): (nullable, kind) for t, c, nullable, kind in owner.execute(query)}
    kinds = {
        "BIGINT": {"int8", "int4", "int2"}, "SMALLINT": {"int2"}, "TEXT": {"text"}, "CITEXT": {"citext"}, "BOOLEAN": {"bool"},
        "DATETIME": {"timestamptz"}, "DATE": {"date"}, "NUMERIC": {"numeric"}, "BLOB": {"bytea"}, "INET": {"inet"},
        "JSONB": {"jsonb"}, "JSON": {"json"}, "ARRAY": {"_text"}, "TSTZRANGE": {"tstzrange"}, "TIME": {"time"},
    }  # fmt: skip
    for table in Base.metadata.sorted_tables:
        for column in table.columns:
            nullable, kind = actual[table.name, column.name]
            where = f"{table.name}.{column.name}"
            assert column.nullable == nullable, where
            assert (
                kind
                in kinds[
                    type(column.type).__name__.upper()
                    if column.type.__visit_name__ == "ARRAY"
                    else str(column.type).split("(")[0]
                ]
            ), where


@pytest.mark.parametrize(
    "statement",
    [
        "UPDATE activity_logs SET action = 'x.y'",
        "DELETE FROM activity_logs",
        "DELETE FROM users",
        "UPDATE messages SET body = 'x'",
        "UPDATE roles SET code = 'ADMIN'",
        "CREATE TABLE extra (id int)",
        "DROP TABLE users",
        "ALTER TABLE activity_logs DISABLE TRIGGER ALL",
    ],
)
def test_the_application_account_is_restricted(database: str, statement: str) -> None:
    with psycopg.connect(f"postgresql://{APP}/{DATABASE}") as c, pytest.raises(psycopg.errors.InsufficientPrivilege):
        c.execute(statement)


def test_the_application_reaches_the_tables_it_needs(owner: psycopg.Connection) -> None:
    tables = [name for (name,) in owner.execute(TABLES)]

    def without(privilege: str) -> list[str]:
        allowed = "SELECT has_table_privilege('corbel_app', %s, %s)"
        return [t for t in tables if owner.execute(allowed, [f"public.{t}", privilege]).fetchone() == (False,)]

    assert without("SELECT") == []
    assert without("INSERT") == ["roles"]
