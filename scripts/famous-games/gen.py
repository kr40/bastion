"""gen.py GAMES.txt OUT.ts EXPORT_NAME "header sentence"

Turns a plain text file of famous games into a TypeScript file, and checks every game move for move
against the engine run of its database copy (g-<db>.txt beside this script).

A game in the text file:

  # id | title | white | black | year | place | result | opening | side | db [| mate]
  blurb: ...
  story: ...        (two or more)
  look: ...         (two or more)
  after: ...
  moves:
  e4: note
  e5: note
"""
import io
import json
import os
import re
import sys

here = os.path.dirname(os.path.abspath(__file__))
src, out, name, header = sys.argv[1:5]


def db_moves(db):
    L = io.open(os.path.join(here, "g-" + db + ".txt"), encoding="utf-8").read().split("\n")
    res = []
    for l in L:
        m = re.match(r"(\d+)(\.+) (\S+)\s+best ", l)
        if m:
            res.append(m.group(3))
    return res


def bare(s):
    return s.replace("+", "").replace("#", "")


games = []
cur = None
in_moves = False
for raw in "\n".join(io.open(one_src.strip(), encoding="utf-8").read() for one_src in src.split(",")).split("\n"):
    line = raw.strip()
    if not line:
        continue
    if line.startswith("# "):
        f = [x.strip() for x in line[2:].split("|")]
        assert len(f) in (10, 11), ("header fields", line)
        cur = dict(id=f[0], title=f[1], white=f[2], black=f[3], year=int(f[4]), place=f[5], result=f[6], opening=f[7], side=f[8], db=f[9],
                   mate=len(f) == 11 and f[10] == "mate", story=[], look=[], moves=[], blurb="", after="")
        assert cur["side"] in ("white", "black"), line
        assert cur["result"] in ("1-0", "0-1", "1/2-1/2"), line
        games.append(cur)
        in_moves = False
        continue
    if line == "moves:":
        in_moves = True
        continue
    key, _, val = line.partition(": ")
    val = val.strip()
    assert val, ("no text", cur["id"], line)
    if key == "after":
        cur["after"] = val
        in_moves = False
    elif in_moves:
        if val == "Back.":
            val = "Back again."
        cur["moves"].append((key, val))
    elif key in ("story", "look"):
        cur[key].append(val)
    elif key == "blurb":
        cur[key] = val
    else:
        raise SystemExit("unknown key %r in %s" % (key, cur["id"]))

problems = []
for g in games:
    ref = db_moves(g["db"])
    mine = [m[0] for m in g["moves"]]
    if len(mine) != len(ref):
        problems.append("%s: %d moves, the database copy has %d" % (g["id"], len(mine), len(ref)))
    for i, (a, b) in enumerate(zip(mine, ref)):
        if bare(a) != bare(b):
            problems.append("%s: ply %d is %s here and %s in the database copy" % (g["id"], i + 1, a, b))
            break
        if a != b:
            problems.append("%s: ply %d written %s, the copy says %s" % (g["id"], i + 1, a, b))
    if len(g["story"]) < 2 or len(g["look"]) < 2:
        problems.append(g["id"] + ": story or look too short")
    if len(g["after"]) <= 40 or len(g["blurb"]) < 20:
        problems.append(g["id"] + ": after or blurb too short")
    for san, note in g["moves"]:
        if len(note) <= 5:
            problems.append("%s: note too short at %s" % (g["id"], san))
    last = mine[-1] if mine else ""
    if g["mate"] != last.endswith("#"):
        problems.append("%s: mate flag %s but last move %s" % (g["id"], g["mate"], last))
if len(set(g["id"] for g in games)) != len(games):
    problems.append("duplicate ids")
if problems:
    print("\n".join(problems))
    raise SystemExit(1)

q = lambda s: json.dumps(s, ensure_ascii=False)
o = ["/**", " * " + header, " * Moves from the reference database in the app; what the engine prefers comes from running each game",
     " * through it. Every game was compared move for move with its database copy when this file was written.", " */",
     'import type { FamousGame } from "./famous-games";', "", "export const %s: FamousGame[] = [" % name]
for g in games:
    o.append("  {")
    for k in ("id", "title", "white", "black"):
        o.append("    %s: %s," % (k, q(g[k])))
    o.append("    year: %d," % g["year"])
    for k in ("place", "result", "opening", "side", "blurb"):
        o.append("    %s: %s," % (k, q(g[k])))
    o.append("    story: [")
    for s in g["story"]:
        o.append("      %s," % q(s))
    o.append("    ],")
    o.append("    look: [%s]," % ", ".join(q(s) for s in g["look"]))
    o.append("    moves: [")
    for san, note in g["moves"]:
        o.append("      [%s, %s]," % (q(san), q(note)))
    o.append("    ],")
    o.append("    after: %s," % q(g["after"]))
    if g["mate"]:
        o.append("    mate: true,")
    o.append("  },")
o.append("];")
o.append("")
io.open(out, "w", encoding="utf-8", newline="\n").write("\n".join(o))
print("wrote", out, len(games), "games,", sum(len(g["moves"]) for g in games), "moves")
