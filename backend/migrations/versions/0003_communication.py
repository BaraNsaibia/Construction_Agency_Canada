"""Appointments, complaints, messages, documents and notifications."""

from migrations.script import run_file

revision = "0003"
down_revision = "0002"


def upgrade() -> None:
    run_file("0003_communication.up.sql")


def downgrade() -> None:
    run_file("0003_communication.down.sql")
