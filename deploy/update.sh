#!/bin/sh
# Ship the latest code on the server: pull, rebuild, restart. Run from anywhere.
#   ./deploy/update.sh
# Writes api/release.json (which commit is running, and when it shipped), so a
# problem soon after an update names that update under "Who to blame".
# If the update fails, a 🔴 SYSTEM ALERT goes to Discord.
set -u
. "$(dirname "$0")/notify.sh"
cd "$ROOT"

fail() {
  echo "update FAILED: $1"
  system_alert "An update failed: $1. The game may still be on the old version, or down." "Server, deploy/update.sh" \
    "Read the error above it in the terminal. To go back: git checkout <previous commit> && ./deploy/update.sh" \
    "$COMPOSE ps ; $COMPOSE logs --since 15m" ""
  exit 1
}

# match GitHub exactly (also after a rewritten history). Untracked files such
# as .env and api/release.json are left alone.
git fetch -q origin main || fail "git fetch couldn't reach GitHub"
git reset -q --hard origin/main || fail "git reset to origin/main failed"
python3 - <<'PY' || fail "couldn't write api/release.json"
import json, subprocess
from datetime import datetime, timezone
log = lambda f: subprocess.check_output(["git", "log", "-1", f"--format={f}"], text=True).strip()
json.dump({"commit": log("%h"), "subject": log("%s"), "author": log("%an"),
           "at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")},
          open("api/release.json", "w"))
PY
$COMPOSE up -d --build || fail "the containers didn't build or start"
docker image prune -f > /dev/null

# wait up to 5 minutes (the question bank loads first) for the api to report healthy
i=0
until [ "$(docker inspect -f '{{.State.Health.Status}}' "$($COMPOSE ps -q api)" 2>/dev/null)" = healthy ]; do
  i=$((i + 1))
  [ $i -ge 60 ] && fail "the api isn't healthy 5 minutes after starting"
  sleep 5
done
$COMPOSE ps
release=$(git log -1 --format='%h "%s" by %an')
echo "updated to $release"
send_discord "🚀 Deployed $release to https://$SITE" || true
