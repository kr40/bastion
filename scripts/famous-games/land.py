"""land.py N SOURCES TICKFILE GAMES TO_COME "header" "history bullet"

One batch of famous games from text to the app: writes src/data/famous-games-more<N>.ts as LIST_GAMES_<N-2>
(checked move for move against the database copies), joins it to the list, ticks the checklist, and sets the counts
in the syllabus, README, LESSONS-CLOSED and HISTORY. Run from the repository root."""
import io
import os
import subprocess
import sys

here = os.path.dirname(os.path.abspath(__file__))
n, sources, tickfile, games, to_come, header, bullet = sys.argv[1:8]
n = int(n)
stem = "famous-games-more%d" % n
export = "LIST_GAMES_%d" % (n - 2)
srcs = ",".join(os.path.join(here, s) for s in sources.split(","))


def run(*args):
    r = subprocess.run([sys.executable] + list(args))
    if r.returncode:
        raise SystemExit(r.returncode)


run(os.path.join(here, "gen.py"), srcs, "src/data/%s.ts" % stem, export, header)
run(os.path.join(here, "wire.py"), stem, export, to_come)

p = "docs/FAMOUS-GAMES-LISTS.md"
s = io.open(p, encoding="utf-8", newline="").read()
for pre in io.open(os.path.join(here, tickfile), encoding="utf-8").read().split("\n"):
    pre = pre.strip()
    if not pre:
        continue
    a = "- [ ] " + pre
    if s.count("- [x] " + pre) == 1 and s.count(a) == 0:
        continue
    assert s.count(a) == 1, (pre, s.count(a))
    s = s.replace(a, "- [x] " + pre)
io.open(p, "w", encoding="utf-8", newline="").write(s)
left = sum(1 for l in s.replace("\r\n", "\n").split("\n") if l.startswith("- [ ]"))
assert left == int(to_come), ("checklist says", left, "to come, given", to_come)
run(os.path.join(here, "counts.py"), games, to_come, bullet)
print("landed", stem, export, "checklist to come:", left)
