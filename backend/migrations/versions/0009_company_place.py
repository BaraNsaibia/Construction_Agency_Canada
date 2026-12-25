"""Where the office is, for the map on the website."""

from migrations.script import run_file

revision = "0009"
down_revision = "0008"


def upgrade() -> None:
    run_file("0009_company_place.up.sql")


def downgrade() -> None:
    run_file("0009_company_place.down.sql")
