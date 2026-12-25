"""The company builds houses only: kinds of house replace the general kinds of building."""

from migrations.script import run_file

revision = "0013"
down_revision = "0012"


def upgrade() -> None:
    run_file("0013_house_categories.up.sql")


def downgrade() -> None:
    run_file("0013_house_categories.down.sql")
