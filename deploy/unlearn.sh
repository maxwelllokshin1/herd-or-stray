#!/bin/sh
# Removes an answer the game learned from players, for good. The daily Discord
# report prints this command, ready to paste, next to each new answer:
#   ./deploy/unlearn.sh fruit "kiwi"
set -eu
if [ $# -lt 2 ]; then
  echo 'Usage: ./deploy/unlearn.sh <question id> "<answer>"'
  exit 1
fi
exec "$(dirname "$0")/daily.sh" unlearn "$@"
