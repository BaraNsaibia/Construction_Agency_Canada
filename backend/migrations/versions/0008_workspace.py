"""Staff workspace: version counters, live staff screens, project covers and deadline notices."""

from migrations.script import run_file

revision = "0008"
down_revision = "0007"


def upgrade() -> None:
    run_file("0008_workspace.up.sql")


def downgrade() -> None:
    run_file("0008_workspace.down.sql")
