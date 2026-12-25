"""Building models and the parts linked to tasks."""

from migrations.script import run_file

revision = "0004"
down_revision = "0003"


def upgrade() -> None:
    run_file("0004_building_models.up.sql")


def downgrade() -> None:
    run_file("0004_building_models.down.sql")
