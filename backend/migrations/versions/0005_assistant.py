"""Assistant conversations, actions and approvals."""

from migrations.script import run_file

revision = "0005"
down_revision = "0004"


def upgrade() -> None:
    run_file("0005_assistant.up.sql")


def downgrade() -> None:
    run_file("0005_assistant.down.sql")
