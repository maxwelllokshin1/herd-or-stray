#!/bin/sh
# Daily database backup on the server. Keeps the last 14 days in ~/backups.
# Install once with:  crontab -e   and add the line
#   15 4 * * * /home/deploy/herd-or-stray/deploy/backup.sh >> /home/deploy/backups/backup.log 2>&1
# If it fails, a 🔴 SYSTEM ALERT goes to Discord.
#
# Restore a backup (this replaces what's in the database):
#   gunzip -c ~/backups/herd-YYYY-MM-DD.sql.gz | docker compose -f compose.prod.yaml exec -T db psql -U herd herd
set -u
. "$(dirname "$0")/notify.sh"
cd "$ROOT"
mkdir -p "$HOME/backups"
file="$HOME/backups/herd-$(date +%F).sql.gz"
tmp="$file.part"

fail() {
  rm -f "$tmp"
  echo "$(date) backup FAILED: $1"
  system_alert "Tonight's database backup failed: $1" "Server, deploy/backup.sh (nightly cron)" \
    "Run it by hand to see the error: ~/herd-or-stray/deploy/backup.sh ; check the db container is Up: $COMPOSE ps db" \
    "~/backups/backup.log ; $COMPOSE logs db --since 24h" "the db container or a full disk (df -h)"
  exit 1
}

# pipefail isn't in every sh: check pg_dump's own status through a file
( $COMPOSE exec -T db pg_dump -U herd --clean --if-exists herd || echo "pg_dump failed" > "$tmp.err" ) | gzip > "$tmp" || fail "gzip couldn't write $tmp"
if [ -f "$tmp.err" ]; then rm -f "$tmp.err"; fail "pg_dump couldn't read the database"; fi
# a real dump of this game is far bigger than this: anything smaller is broken
[ "$(stat -c %s "$tmp")" -gt 20000 ] || fail "the dump is only $(stat -c %s "$tmp") bytes"
mv "$tmp" "$file"
find "$HOME/backups" -name 'herd-*.sql.gz' -mtime +14 -delete
echo "$(date) saved $file ($(du -h "$file" | cut -f1))"
