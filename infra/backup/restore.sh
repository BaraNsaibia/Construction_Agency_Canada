#!/bin/sh
# Puts a backup back: restore.sh 2026-01-31T070000Z. Replaces the present database and files.
set -eu
from=/backups/${1:?Name the backup, for example 2026-01-31T070000Z}
[ "${2:-}" = --replace-everything ] || { echo "This replaces the whole database and all files. Add --replace-everything to go on."; exit 1; }
(cd "$from" && sha256sum -c SHA256SUMS)
# One transaction: if anything fails, the database stays as it was.
pg_restore --clean --if-exists --single-transaction --exit-on-error --dbname="$PGDATABASE" "$from/database.dump"
find /data -mindepth 1 -delete
tar -C /data -xf "$from/files.tar"
echo "Restored $1."
