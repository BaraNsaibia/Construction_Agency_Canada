"""Requests, projects, tasks, costs and quotations."""

from migrations.script import run_file

revision = "0002"
down_revision = "0001"


def upgrade() -> None:
    run_file("0002_projects.up.sql")


def downgrade() -> None:
    run_file("0002_projects.down.sql")
