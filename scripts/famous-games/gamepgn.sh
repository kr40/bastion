#!/usr/bin/env bash
# gamepgn.sh NAME FILE.pgn [DEPTH]: like game.sh, for a score that comes from a PGN file and not from the reference database.
name="$1"; file="$2"; depth="${3:-14}"
S="$(dirname "$0")"
pgn=$(cat "$file")
echo "$pgn" | grep '^\[' > "$S/g-$name.txt"
moves=$(echo "$pgn" | grep -v '^\[' | tr '\n' ' ' | sed -E 's/\{[^}]*\}//g; s/\([^)]*\)//g; s/\$[0-9]+//g')
node scripts/analyze-game.mjs "$moves" "$depth" 2>&1 | grep -v '^JSON' >> "$S/g-$name.txt"
echo "done $name" >> "$S/g-$name.txt"
