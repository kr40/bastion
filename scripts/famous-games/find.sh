#!/usr/bin/env bash
# find.sh "white|black|from|to[|result]" ... : candidates in the reference database
for q in "$@"; do
  IFS='|' read -r w b f t r <<< "$q"
  url="http://localhost:3000/api/databases?search=1&white=$w&black=$b&yearFrom=$f&yearTo=$t&includeDuplicates=1"
  [ -n "$r" ] && url="$url&result=$r"
  echo "== $w - $b $f"
  curl -s "$url" | python -c "
import sys,json
try:
    gs=json.load(sys.stdin)['games']
except Exception as e:
    print('  ERR',e); gs=[]
for g in gs[:7]: print('  %s-%s %s-%s %s %s rd %s %s %s' % (g['db'],g['id'],g['white'][:16],g['black'][:16],g['date'],g['event'][:26],g['round'],g['plies'],g['result']))"
done
