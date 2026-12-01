"""xcheck.py name... : compares each engine run (g-name.txt, moves from the app's reference database) with the same game
in the public Lichess masters database. Prints SAME, or where they first differ. Saves the Lichess score as x-name.pgn.
One request a second; stops at the first refusal."""
import io
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

here = os.path.dirname(os.path.abspath(__file__))


def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": "chess-study-script", "Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=40) as r:
        return r.read().decode("utf-8")


src = io.open(os.path.join(here, "show2.py"), encoding="utf-8").read().split("\nfor name in sys.argv[1:]:")[0]
ns = {"__file__": os.path.join(here, "show2.py")}
exec(src, ns)


def to_uci(sans):
    b = ns["start"]()
    out, ep, white = [], None, True
    for san in sans:
        before = dict(b)
        ns["play"](b, san, white, ep)
        s = san.rstrip("+#")
        if s in ("O-O", "O-O-O"):
            r = "1" if white else "8"
            out.append("e" + r + ("g" if s == "O-O" else "c") + r)
        else:
            promo = ""
            if "=" in s:
                promo = s[-1].lower()
                s = s[:-2]
            to = s[-2:]
            tx, ty = "abcdefgh".index(to[0]), int(to[1]) - 1
            kind = s[0] if s[0] in "KQRBN" else "P"
            mover = [sq for sq in before if sq not in b and before[sq].isupper() == white and before[sq].upper() == kind and sq != (tx, ty)]
            sq = mover[0]
            out.append("abcdefgh"[sq[0]] + str(sq[1] + 1) + to + promo)
        white = not white
    return out


def bare(s):
    return s.replace("+", "").replace("#", "")


def g_file(name):
    L = io.open(os.path.join(here, "g-" + name + ".txt"), encoding="utf-8").read().split("\n")
    head = {}
    sans = []
    for l in L:
        m = re.match(r'\[(\w+) "(.*)"\]', l)
        if m:
            head[m.group(1)] = m.group(2)
        m = re.match(r"(\d+)(\.+) (\S+)\s+best ", l)
        if m:
            sans.append(m.group(3))
    return head, sans


def pgn_moves(text):
    body = "\n".join(l for l in text.split("\n") if not l.startswith("["))
    body = re.sub(r"\{[^}]*\}", " ", body)
    toks = [t for t in body.split() if not re.match(r"^\d+\.+$", t) and t not in ("1-0", "0-1", "1/2-1/2", "*")]
    return [re.sub(r"^\d+\.+", "", t) for t in toks if re.sub(r"^\d+\.+", "", t)]


for name in sys.argv[1:]:
    try:
        head, sans = g_file(name)
        year = int((head.get("Date") or "0")[:4] or 0)
        if year < 1952:
            print(name, "before 1952, not in that database")
            continue
        games = []
        for n in (30, 20, 14, 10, 6):
            n = min(n, len(sans) - 2)
            ucis = to_uci(sans[:n])
            q = {"play": ",".join(ucis), "topGames": "15", "moves": "0", "since": str(year - 1), "until": str(year + 1)}
            d = json.loads(get("https://explorer.lichess.ovh/masters?" + urllib.parse.urlencode(q)))
            time.sleep(1.1)
            games = d.get("topGames", [])
            if games:
                break
        w = (head.get("White") or "").split(",")[0].split()[0].lower()[:5]
        bl = (head.get("Black") or "").split(",")[0].split()[0].lower()[:5]
        pick = [g for g in games if g["white"]["name"].lower().startswith(w) or g["black"]["name"].lower().startswith(bl)]
        if not pick and len(games) == 1:
            pick = games
        if not pick:
            print(name, "NOT FOUND there (%d games at ply %d)" % (len(games), n))
            continue
        best = None
        for g in pick[:3]:
            text = get("https://explorer.lichess.ovh/masters/pgn/" + g["id"])
            time.sleep(1.1)
            theirs = pgn_moves(text)
            mine = [bare(x) for x in sans]
            th = [bare(x) for x in theirs]
            at = next((i for i in range(min(len(mine), len(th))) if mine[i] != th[i]), -1)
            same = at == -1 and len(mine) == len(th)
            res = (same, at if at != -1 else min(len(mine), len(th)), g, text, theirs)
            if best is None or res[0] or res[1] > best[1]:
                best = res
            if same:
                break
        same, at, g, text, theirs = best
        io.open(os.path.join(here, "x-" + name + ".pgn"), "w", encoding="utf-8", newline="\n").write(text)
        who = "%s - %s %s" % (g["white"]["name"], g["black"]["name"], g.get("year"))
        if same:
            print(name, "SAME", len(sans), "|", who)
        else:
            a = sans[at] if at < len(sans) else "(ends)"
            b2 = theirs[at] if at < len(theirs) else "(ends)"
            print(name, "DIFFERS at ply %d: here %s, there %s; lengths %d and %d | %s" % (at + 1, a, b2, len(sans), len(theirs), who))
    except urllib.error.HTTPError as e:
        print(name, "HTTP", e.code, "- stopping")
        break
    except Exception as e:  # noqa
        print(name, "ERROR", repr(e)[:120])
