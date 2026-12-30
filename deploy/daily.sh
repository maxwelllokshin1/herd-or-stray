#!/bin/sh
# The game's daily tools, on the server, from anywhere:
#   ./deploy/daily.sh learned          answers learned this week
#   ./deploy/daily.sh rejects --check  the most refused guesses, sorted by why
#   ./deploy/daily.sh show             today's questions
#   ./deploy/daily.sh diagnose         the daily report, printed
# (every command: api/scripts/daily.js)
set -eu
cd "$(dirname "$0")/.."
exec docker compose -f compose.prod.yaml exec -T api npm run --silent daily -- "$@"
