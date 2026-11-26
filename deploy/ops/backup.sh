#!/bin/bash
set -euo pipefail
umask 077
cd /opt/lol
exec 9>/run/lock/lol-postgres-backup.lock
flock -n 9 || exit 0
install -d -m 700 /var/backups/lol/postgres
stamp=$(date -u +%Y%m%dT%H%M%SZ)
target="/var/backups/lol/postgres/lol-${stamp}.dump"
temporary="${target}.tmp"
trap 'rm -f -- "$temporary"' EXIT
docker compose exec -T postgres pg_dump -U postgres -d lol -Fc > "$temporary"
test -s "$temporary"
docker compose exec -T postgres pg_restore --list < "$temporary" >/dev/null
mv -- "$temporary" "$target"
(cd /var/backups/lol/postgres && sha256sum "$(basename "$target")" > "$(basename "$target").sha256")
find /var/backups/lol/postgres -maxdepth 1 -type f \( -name 'lol-*.dump' -o -name 'lol-*.dump.sha256' \) -mtime +14 -delete
printf 'Backup complete: %s\n' "$target"
