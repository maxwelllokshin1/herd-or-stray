#!/bin/sh
# Checks the server every 5 minutes and sends a 🔴 SYSTEM ALERT to Discord when
# something is wrong: the same alert again every 6 hours while it lasts, and a
# ✅ message once it's fixed. Install once (docs/deploy.md, step 8) with
#   crontab -e   and add the line
#   */5 * * * * /home/deploy/herd-or-stray/deploy/watchdog.sh >> /home/deploy/backups/watchdog.log 2>&1
set -u
. "$(dirname "$0")/notify.sh"

STATE="$HOME/.herd-or-stray-watch" # one file per problem that's going on
mkdir -p "$STATE"
REPEAT=21600 # 6 hours
now=$(date +%s)
LOGS_HINT="$COMPOSE logs --since 1h ; $COMPOSE ps"

# problem <check> <what> <where> <todo> <look> <blame>
problem() {
  file="$STATE/$1"
  last=$(cat "$file" 2>/dev/null || echo 0)
  if [ $((now - last)) -ge $REPEAT ]; then
    system_alert "$2" "$3" "$4" "$5" "$6" && echo "$now" > "$file"
    echo "$(date) alert: $1"
  fi
}
# fine <check> <what's working again>
fine() {
  rm -f "$STATE/$1.fails"
  if [ -f "$STATE/$1" ]; then
    send_discord "✅ Fixed: $2" && rm -f "$STATE/$1"
    echo "$(date) fixed: $1"
  fi
}

# --- Docker and the three containers ---
if ! docker info > /dev/null 2>&1; then
  problem docker "Docker isn't running, so the whole game is down." "Server: the Docker service" \
    "sudo systemctl restart docker ; then cd ~/herd-or-stray && $COMPOSE up -d" \
    "sudo journalctl -u docker --since '1 hour ago'" "the server (DigitalOcean droplet) or a system update"
  exit 0
fi
fine docker "Docker is running again."

running=$($COMPOSE ps --status running --services 2>/dev/null)
for svc in web api db; do
  case $svc in
    web) part="web (Caddy: HTTPS and the game files)" ;;
    api) part="api (the game's server)" ;;
    db) part="db (Postgres: every answer and score)" ;;
  esac
  if printf '%s\n' "$running" | grep -qx "$svc"; then
    fine "container-$svc" "the $svc container is running again."
  else
    problem "container-$svc" "The $svc container isn't running (stopped or crash-looping). Players can't play." \
      "Server, container $part" \
      "cd ~/herd-or-stray && $COMPOSE up -d ; if it stops again, read its logs" \
      "$COMPOSE logs $svc --since 1h" "the $svc container"
  fi
done

# --- the game from outside, like a player (two failures in a row, so a blip isn't an alert) ---
if curl -fsS --max-time 15 "https://$SITE/api/health" 2>/dev/null | grep -q '"ok":true'; then
  fine site "https://$SITE is reachable again."
else
  fails=$(( $(cat "$STATE/site.fails" 2>/dev/null || echo 0) + 1 ))
  echo "$fails" > "$STATE/site.fails"
  if [ "$fails" -ge 2 ]; then
    problem site "https://$SITE/api/health hasn't answered OK for $((fails * 5)) minutes. Players can't load the game." \
      "Between players and the api: DNS, Caddy (web) or the api" \
      "Check the containers ($COMPOSE ps). If all are Up, check the domain still points at this server (GoDaddy DNS) and Caddy's certificate in its logs." \
      "$COMPOSE logs web api --since 1h" "the domain/DNS, Caddy, or the api"
  fi
fi

# --- disk and memory ---
disk=$(df -P / | awk 'NR==2 { sub("%", "", $5); print $5 }')
if [ "$disk" -ge 90 ]; then
  problem disk "The disk is $disk% full. At 100% the database stops saving answers." "Server disk" \
    "Free space: docker system prune -f ; delete old ~/backups files ; or resize the droplet in DigitalOcean" \
    "du -sh ~/backups /var/lib/docker ; df -h" "growth over time (backups, Docker images)"
else
  fine disk "disk is down to $disk% used."
fi
mem=$(free | awk '/^Mem:/ { print int($7 * 100 / $2) }')
if [ "$mem" -lt 5 ]; then
  problem memory "Only $mem% of memory is free: the game will slow down or crash." "Server memory" \
    "Restart the game: cd ~/herd-or-stray && $COMPOSE restart ; if it keeps happening, resize the droplet" \
    "docker stats --no-stream ; free -h" "too many players for the droplet size, or a memory leak in the api"
else
  fine memory "memory is back to $mem% free."
fi

# --- backups (once there is a first one) ---
latest=$(ls -t "$HOME"/backups/herd-*.sql.gz 2>/dev/null | head -n 1)
if [ -n "$latest" ]; then
  age=$(( (now - $(stat -c %Y "$latest")) / 3600 ))
  if [ "$age" -ge 26 ]; then
    problem backup "No database backup for $age hours (the last is $(basename "$latest"))." "Server, nightly backup (deploy/backup.sh in cron)" \
      "Run it by hand: ~/herd-or-stray/deploy/backup.sh ; then check crontab -l still has its line" \
      "~/backups/backup.log" "the backup cron job"
  else
    fine backup "backups are running again."
  fi
fi

# --- HTTPS certificate (Caddy renews 30 days ahead, so under 14 means renewing is failing) ---
end=$(echo | openssl s_client -servername "$SITE" -connect "$SITE:443" 2>/dev/null | openssl x509 -noout -enddate 2>/dev/null | cut -d= -f2)
if [ -n "$end" ]; then
  left=$(( ($(date -d "$end" +%s) - now) / 86400 ))
  if [ "$left" -lt 14 ]; then
    problem cert "The HTTPS certificate runs out in $left days and Caddy hasn't renewed it. After that, browsers block the game." \
      "Caddy (web container), certificate for $SITE" \
      "Check the domain still points at this server and ports 80/443 are open (sudo ufw status), then $COMPOSE restart web" \
      "$COMPOSE logs web --since 24h | grep -i -e acme -e certificate" "the domain/DNS or Let's Encrypt"
  else
    fine cert "the HTTPS certificate was renewed ($left days left)."
  fi
fi
