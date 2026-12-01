#!/usr/bin/env bash
# batch.sh "name ref" ... : runs game.sh for each, one after another
S="$(dirname "$0")"
for pair in "$@"; do
  set -- $pair
  [ -f "$S/g-$1.txt" ] && grep -q "^done $1" "$S/g-$1.txt" && continue
  bash "$S/game.sh" "$1" "$2" >/dev/null 2>&1
done
echo finished
