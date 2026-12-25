"""${message}."""

from migrations.script import run_file

revision = "${up_revision}"
down_revision = ${repr(down_revision)}


def upgrade() -> None:
    run_file("${up_revision}_NAME.up.sql")


def downgrade() -> None:
    run_file("${up_revision}_NAME.down.sql")
