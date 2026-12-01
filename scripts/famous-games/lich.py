"""lich.py find "e4 c5 Nf3 ..." [since until]   : master games on Lichess that pass through the position after these SAN moves
lich.py pgn ID OUT.pgn                          : saves the PGN of one master game

Uses the public masters explorer (no account, no token). Only chess moves are sent."""
import io
import json
import os
import sys
import urllib.parse
import urllib.request

here = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, here)


def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": "chess-study-script", "Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read().decode("utf-8")


def to_uci(sans):
    """SAN list to UCI with the small replayer from show2 (imported by exec to avoid running its main loop)."""
    src = io.open(os.path.join(here, "show2.py"), encoding="utf-8").read().split("\nfor name in sys.argv[1:]:")[0]
    ns = {"__file__": os.path.join(here, "show2.py")}
    exec(src, ns)
    b = ns["start"]()
    out = []
    ep = None
    white = True
    for san in sans:
        before = dict(b)
        ns["play"](b, san, white, ep)
        s = san.rstrip("+#")
        if s in ("O-O", "O-O-O"):
            r = "1" if white else "8"
            out.append("e" + r + ("g" if s == "O-O" else "c") + r)
        else:
            # the square that emptied and held the mover, and the destination
            promo = ""
            if "=" in s:
                promo = s[-1].lower()
                s = s[:-2]
            to = s[-2:]
            tx, ty = "abcdefgh".index(to[0]), int(to[1]) - 1
            frm = [sq for sq in before if sq not in b and before[sq].isupper() == white and sq != (tx, ty)]
            mover = [sq for sq in frm if before[sq].upper() == (s[0] if s[0] in "KQRBN" else "P")]
            sq = mover[0]
            out.append("abcdefgh"[sq[0]] + str(sq[1] + 1) + to + promo)
        white = not white
    return out


cmd = sys.argv[1]
if cmd == "find":
    sans = sys.argv[2].split()
    q = {"play": ",".join(to_uci(sans)), "topGames": "15", "moves": "0"}
    if len(sys.argv) > 4:
        q["since"], q["until"] = sys.argv[3], sys.argv[4]
    d = json.loads(get("https://explorer.lichess.ovh/masters?" + urllib.parse.urlencode(q)))
    print("games here:", d.get("white", 0) + d.get("draws", 0) + d.get("black", 0))
    for g in d.get("topGames", []):
        print(" ", g["id"], g["white"]["name"], "-", g["black"]["name"], g.get("year"), g.get("month"), g.get("winner"))
elif cmd == "pgn":
    text = get("https://explorer.lichess.ovh/masters/pgn/" + sys.argv[2])
    io.open(sys.argv[3], "w", encoding="utf-8", newline="\n").write(text)
    print(text[-400:])
