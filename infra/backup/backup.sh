#!/bin/sh
# Writes one dated folder with the database and the uploaded files. "backup.sh nightly" does that every night.
set -eu

once() {
  stamp=$(date -u +%Y-%m-%dT%H%M%SZ)
  part=/backups/.unfinished-$stamp
  mkdir -p "$part"
  pg_dump --format=custom --no-password --file="$part/database.dump"
  # The rows are read first. A file that arrives meanwhile is only extra; a file that a row needs is never missing.
  tar -C /data -cf "$part/files.tar" .
  pg_restore --list "$part/database.dump" > /dev/null
  (cd "$part" && sha256sum database.dump files.tar > SHA256SUMS)
  # Only a finished backup gets its name.
  mv "$part" "/backups/$stamp"
  echo "Backup $stamp written: $(du -sh "/backups/$stamp" | cut -f1)"
  find /backups -mindepth 1 -maxdepth 1 -type d -name '20*Z' -mtime +"${BACKUP_KEEP_DAYS:-30}" -exec rm -rf {} +
  find /backups -mindepth 1 -maxdepth 1 -type d -name '.unfinished-*' -mmin +720 -exec rm -rf {} +
}

if [ "${1:-}" != nightly ]; then once; exit; fi

while true; do
  now=$(date -u +%s) at=$(( ${BACKUP_HOUR_UTC:-7} * 3600 ))
  sleep $(( (at - now % 86400 + 86400 - 1) % 86400 + 1 ))
  once || echo "BACKUP FAILED" >&2
done
