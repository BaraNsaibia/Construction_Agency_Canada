"""Building models that people import: where the file came from, what was found in it, and drafts under review."""

from migrations.script import run_file

revision = "0010"
down_revision = "0009"


def upgrade() -> None:
    run_file("0010_model_import.up.sql")


def downgrade() -> None:
    run_file("0010_model_import.down.sql")
