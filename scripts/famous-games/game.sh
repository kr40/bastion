#!/usr/bin/env bash
# game.sh NAME REF [DEPTH]: the moves of a game from the reference database, with the engine's view of each.
name="$1"; ref="$2"; depth="${3:-14}"
S="$(dirname "$0")"
pgn=$(curl -s "http://localhost:3000/api/databases?game=$ref")
echo "$pgn" | grep '^\[' > "$S/g-$name.txt"
moves=$(echo "$pgn" | grep -v '^\[' | tr '\n' ' ' | sed -E 's/\{[^}]*\}//g; s/\([^)]*\)//g; s/\$[0-9]+//g')
node scripts/analyze-game.mjs "$moves" "$depth" 2>&1 | grep -v '^JSON' >> "$S/g-$name.txt"
echo "done $name" >> "$S/g-$name.txt"
