"""One inbox for quote requests and questions."""

from migrations.script import run_file

revision = "0015"
down_revision = "0014"


def upgrade() -> None:
    run_file("0015_inbox.up.sql")


def downgrade() -> None:
    run_file("0015_inbox.down.sql")
