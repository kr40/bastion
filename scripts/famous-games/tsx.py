"""tsx.py : for every x-<name>.pgn here (a score from the Lichess masters database), finds the game in the app's
famous-games files whose moves it matches and reports SAME or the first difference. The match is by the g-file name to id
table given as NAME=ID pairs on the command line, or by NAME itself when it is an id."""
import glob
import io
import os
import re
import sys

here = os.path.dirname(os.path.abspath(__file__))
pairs = dict(a.split("=") for a in sys.argv[1:])

games = {}
for f in glob.glob("src/data/famous-games*.ts"):
    if f.endswith(".test.ts"):
        continue
    text = io.open(f, encoding="utf-8").read()
    for m in re.finditer(r'id: "([a-z0-9-]+)",(.*?)\n    after:', text, re.S):
        moves = re.findall(r'^\s+\["([^"]+)", ', m.group(2), re.M)
        if moves:
            games[m.group(1)] = moves


def pgn_moves(text):
    body = "\n".join(l for l in text.split("\n") if not l.startswith("["))
    toks = [t for t in body.split() if not re.match(r"^\d+\.+$", t) and t not in ("1-0", "0-1", "1/2-1/2", "*")]
    return [re.sub(r"^\d+\.+", "", t) for t in toks if re.sub(r"^\d+\.+", "", t)]


bare = lambda s: s.replace("+", "").replace("#", "")
same = diff = missing = 0
for x in sorted(glob.glob(os.path.join(here, "x-*.pgn"))):
    name = os.path.basename(x)[2:-4]
    gid = pairs.get(name, name)
    if gid not in games:
        missing += 1
        continue
    mine = [bare(m) for m in games[gid]]
    theirs = [bare(m) for m in pgn_moves(io.open(x, encoding="utf-8").read())]
    at = next((i for i in range(min(len(mine), len(theirs))) if mine[i] != theirs[i]), -1)
    if at == -1 and len(mine) == len(theirs):
        same += 1
    else:
        diff += 1
        a = mine[at] if 0 <= at < len(mine) else "(ends)"
        b = theirs[at] if 0 <= at < len(theirs) else "(ends)"
        if at == -1:
            at = min(len(mine), len(theirs))
            a = mine[at] if at < len(mine) else "(ends)"
            b = theirs[at] if at < len(theirs) else "(ends)"
        print("%s: ply %d app %s, Lichess %s; lengths %d and %d" % (gid, at + 1, a, b, len(mine), len(theirs)))
print("same %d, different %d, not in the app yet %d" % (same, diff, missing))
