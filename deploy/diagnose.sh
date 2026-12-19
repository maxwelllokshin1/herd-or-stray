#!/bin/sh
# The daily Discord report. Install once (docs/deploy.md, step 8) with
#   crontab -e   and add the line
#   0 9 * * * /home/deploy/herd-or-stray/deploy/diagnose.sh >> /home/deploy/backups/diagnose.log 2>&1
# Run it by hand any time to get a report now.
set -u
. "$(dirname "$0")/notify.sh"

# is the game reachable from outside? (through Caddy and HTTPS, like a player)
if curl -fsS --max-time 15 "https://$SITE/api/health" 2>/dev/null | grep -q '"ok":true'; then up=1; else up=0; fi

# the newest backup
latest=$(ls -t "$HOME"/backups/herd-*.sql.gz 2>/dev/null | head -n 1)
backup_at=''
backup_size=''
if [ -n "$latest" ]; then
  backup_at=$(stat -c %Y "$latest")
  backup_size=$(du -h "$latest" | cut -f1)B
fi
disk=$(df -P / | awk 'NR==2 { sub("%", "", $5); print $5 }')
mem=$(free | awk '/^Mem:/ { print int($7 * 100 / $2) }')

# when cron runs this report next, from its line in crontab (minute and hour,
# in the server's clock), so the report can say how long until the next one
next_report=''
line=$(crontab -l 2>/dev/null | grep -v '^#' | grep 'deploy/diagnose.sh' | head -n 1)
min=$(printf '%s' "$line" | awk '{ print $1 }')
hour=$(printf '%s' "$line" | awk '{ print $2 }')
case "${min:-x}${hour:-x}" in
  *[!0-9]*) ;; # not a plain "M H * * *" line: leave it out
  *)
    next_report=$(date -d "today $hour:$min" +%s)
    [ "$next_report" -le "$(date +%s)" ] && next_report=$(date -d "tomorrow $hour:$min" +%s)
    ;;
esac

if ! $COMPOSE exec -T \
  -e GAME_UP="$up" -e BACKUP_AT="$backup_at" -e BACKUP_SIZE="$backup_size" \
  -e DISK_PCT="$disk" -e MEM_FREE_PCT="$mem" -e NEXT_REPORT_AT="$next_report" \
  api npm run --silent daily -- diagnose --send; then
  system_alert \
    "The daily report couldn't be made: the API didn't answer (game reachable: $([ "$up" = 1 ] && echo yes || echo no))." \
    "Server, deploy/diagnose.sh -> api container" \
    "Check the containers: $COMPOSE ps. If the api isn't Up (healthy), restart it: $COMPOSE up -d" \
    "$COMPOSE logs api --since 24h ; ~/backups/diagnose.log" \
    "the api container"
fi
