"""Accounts, sessions, settings and the activity log."""

from migrations.script import run_file

revision = "0001"
down_revision = None


def upgrade() -> None:
    run_file("0001_identity.up.sql")


def downgrade() -> None:
    run_file("0001_identity.down.sql")
