"""Runs the SQL files next to this module. Plain SQL keeps constraints and triggers readable."""

from pathlib import Path

from alembic import op

FOLDER = Path(__file__).parent / "sql"


def run_sql(text: str) -> None:
    """Send several statements as they are, without treating % or : as parameters."""
    op.get_bind().connection.driver_connection.execute(text)


def run_file(name: str) -> None:
    run_sql((FOLDER / name).read_text(encoding="utf-8"))
