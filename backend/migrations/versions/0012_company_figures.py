"""Figures about the company, kept in the database instead of in the website's code."""

from migrations.script import run_file

revision = "0012"
down_revision = "0011"


def upgrade() -> None:
    run_file("0012_company_figures.up.sql")


def downgrade() -> None:
    run_file("0012_company_figures.down.sql")
