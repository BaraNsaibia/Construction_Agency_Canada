"""Ratings by the clients of their own projects."""

from migrations.script import run_file

revision = "0014"
down_revision = "0013"


def upgrade() -> None:
    run_file("0014_project_ratings.up.sql")


def downgrade() -> None:
    run_file("0014_project_ratings.down.sql")
