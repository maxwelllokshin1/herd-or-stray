#!/bin/sh
# Shared by the deploy scripts: sends messages to the Discord webhook in .env.
# Not run on its own; the other scripts load it with:  . ./deploy/notify.sh
# Needs python3 (on Ubuntu already) to build the JSON safely.

ROOT=$(cd "$(dirname "$0")/.." && pwd)
COMPOSE="docker compose -f $ROOT/compose.prod.yaml"

# a value from .env, without running the file
env_value() {
  sed -n "s/^$1=//p" "$ROOT/.env" 2>/dev/null | tail -n 1 | sed -e 's/^"//' -e 's/"$//' -e "s/^'//" -e "s/'$//"
}
WEBHOOK=$(env_value DISCORD_WEBHOOK_URL)
SITE=$(env_value SITE_DOMAIN)

# send_discord "text": posts it, or prints it when there's no webhook yet
send_discord() {
  if [ -z "$WEBHOOK" ]; then
    printf '[no DISCORD_WEBHOOK_URL in .env, so here instead]\n%s\n' "$1"
    return 0
  fi
  printf '%s' "$1" | python3 -c '
import json, sys
text = sys.stdin.read()
print(json.dumps({"content": text[:2000], "allowed_mentions": {"parse": []}}))' |
    curl -fsS --max-time 15 -H 'Content-Type: application/json' -d @- "$WEBHOOK" > /dev/null
}

# who_to_blame "fallback": an update shipped in the last 24 hours is the usual suspect
who_to_blame() {
  python3 - "$ROOT/api/release.json" "$1" <<'PY'
import json, sys, time
from datetime import datetime
path, fallback = sys.argv[1], sys.argv[2]
try:
    r = json.load(open(path))
    age = time.time() - datetime.fromisoformat(r["at"].replace("Z", "+00:00")).timestamp()
except Exception:
    age = None
if age is not None and age < 86400:
    h = int(age // 3600)
    when = f"{h} hour{'s' if h != 1 else ''} ago" if h else f"{max(1, int(age // 60))} min ago"
    update = f'the last update ({r["commit"]} "{r["subject"]}" by {r["author"]}, {when})'
    print(f"Probably {update}, otherwise {fallback}" if fallback else f"Probably {update}")
else:
    print(fallback)
PY
}

# system_alert "what" "where" "what to do" "where to look" "blame fallback"
system_alert() {
  blame=$(who_to_blame "$5")
  msg="🔴 🔴 🔴 🔴 🔴  SYSTEM ALERT 🔴 🔴 🔴 🔴 🔴
- **What happened:** $1
- **Where it happened:** $2
- **What to do about it:** $3
- **Where to look:** $4"
  [ -n "$blame" ] && msg="$msg
- **Who to blame:** $blame"
  send_discord "$msg"
}
