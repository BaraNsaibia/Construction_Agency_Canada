"""The assistants at work: confirmations, unfinished answers, reports and live updates."""

from migrations.script import run_file

revision = "0011"
down_revision = "0010"


def upgrade() -> None:
    run_file("0011_agents.up.sql")


def downgrade() -> None:
    run_file("0011_agents.down.sql")
