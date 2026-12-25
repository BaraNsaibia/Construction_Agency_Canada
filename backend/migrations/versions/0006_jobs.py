"""Background jobs. The tables belong to the Procrastinate library and get a schema of their own."""

from migrations.script import run_file, run_sql

revision = "0006"
down_revision = "0005"


def upgrade() -> None:
    from procrastinate.schema import SchemaManager

    run_sql("CREATE SCHEMA jobs; SET LOCAL search_path TO jobs, public;")
    run_sql(SchemaManager.get_schema())
    run_sql("""
        SET LOCAL search_path TO public;
        GRANT USAGE ON SCHEMA jobs TO corbel_app;
        GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA jobs TO corbel_app;
        GRANT USAGE ON ALL SEQUENCES IN SCHEMA jobs TO corbel_app;
    """)


def downgrade() -> None:
    run_file("0006_jobs.down.sql")
