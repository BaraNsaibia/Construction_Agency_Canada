#!/bin/sh
# Runs once, when the database volume is created. The application signs in as corbel_app, which owns nothing:
# it can read and write rows as each migration grants, but cannot change tables.
set -eu
psql -v ON_ERROR_STOP=1 -v password="$POSTGRES_APP_PASSWORD" --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<'SQL'
CREATE ROLE corbel_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT PASSWORD :'password';
SQL
