"""Client portal: complaint history, notes on appointments and live notifications."""

from migrations.script import run_file

revision = "0007"
down_revision = "0006"


def upgrade() -> None:
    run_file("0007_portal.up.sql")


def downgrade() -> None:
    run_file("0007_portal.down.sql")
