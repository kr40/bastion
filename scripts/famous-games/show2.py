"""show2.py name... : the moves of an engine run, with what each capture took and the position every few moves.
A small SAN replayer of its own, so it needs nothing installed."""
import os
import re
import sys

here = os.path.dirname(os.path.abspath(__file__))
EVERY = int(os.environ.get("EVERY", "8"))


def start():
    rows = ["rnbqkbnr", "pppppppp", "........", "........", "........", "........", "PPPPPPPP", "RNBQKBNR"]
    b = {}
    for r, row in enumerate(rows):
        for f, ch in enumerate(row):
            if ch != ".":
                b[(f, 7 - r)] = ch
    return b


def fen(b):
    out = []
    for r in range(7, -1, -1):
        row, gap = "", 0
        for f in range(8):
            p = b.get((f, r))
            if p:
                if gap:
                    row += str(gap)
                    gap = 0
                row += p
            else:
                gap += 1
        if gap:
            row += str(gap)
        out.append(row)
    return "/".join(out)


def white(p):
    return p.isupper()


def attacks(b, frm, to):
    """Does the piece on frm attack the square to (ignoring pins)?"""
    p = b[frm]
    k = p.upper()
    dx, dy = to[0] - frm[0], to[1] - frm[1]
    if k == "N":
        return (abs(dx), abs(dy)) in ((1, 2), (2, 1))
    if k == "K":
        return max(abs(dx), abs(dy)) == 1
    if k == "P":
        return abs(dx) == 1 and dy == (1 if white(p) else -1)
    straight = dx == 0 or dy == 0
    diag = abs(dx) == abs(dy)
    if (k == "R" and not straight) or (k == "B" and not diag) or (k == "Q" and not (straight or diag)):
        return False
    if dx == 0 and dy == 0:
        return False
    sx = (dx > 0) - (dx < 0)
    sy = (dy > 0) - (dy < 0)
    x, y = frm[0] + sx, frm[1] + sy
    while (x, y) != to:
        if (x, y) in b:
            return False
        x, y = x + sx, y + sy
    return True


def in_check(b, is_white):
    king = "K" if is_white else "k"
    ks = [sq for sq, p in b.items() if p == king]
    if not ks:
        return False
    for sq, p in b.items():
        if white(p) != is_white and attacks(b, sq, ks[0]):
            return True
    return False


def play(b, san, is_white, ep):
    """Applies a SAN move. Returns (captured piece or '', new en-passant square or None)."""
    s = san.rstrip("+#!?")
    if s in ("O-O", "O-O-O"):
        r = 0 if is_white else 7
        if s == "O-O":
            b[(6, r)] = b.pop((4, r))
            b[(5, r)] = b.pop((7, r))
        else:
            b[(2, r)] = b.pop((4, r))
            b[(3, r)] = b.pop((0, r))
        return "", None
    promo = None
    m = re.search(r"=([QRBN])$", s)
    if m:
        promo = m.group(1)
        s = s[:-2]
    to = ("abcdefgh".index(s[-2]), int(s[-1]) - 1)
    body = s[:-2].replace("x", "")
    kind = "P"
    if body and body[0] in "KQRBN":
        kind = body[0]
        body = body[1:]
    hint_f = next((("abcdefgh".index(c)) for c in body if c in "abcdefgh"), None)
    hint_r = next((int(c) - 1 for c in body if c in "12345678"), None)
    me = kind if is_white else kind.lower()
    taken = b.get(to, "")
    cands = []
    for sq, p in list(b.items()):
        if p != me:
            continue
        if hint_f is not None and sq[0] != hint_f:
            continue
        if hint_r is not None and sq[1] != hint_r:
            continue
        ok = False
        if kind == "P":
            d = 1 if is_white else -1
            if "x" in san:
                ok = abs(sq[0] - to[0]) == 1 and to[1] - sq[1] == d
            else:
                ok = sq[0] == to[0] and (to[1] - sq[1] == d or (to[1] - sq[1] == 2 * d and sq[1] == (1 if is_white else 6) and (sq[0], sq[1] + d) not in b))
        else:
            ok = attacks(b, sq, to)
        if not ok:
            continue
        # legality: must not leave own king in check
        nb = dict(b)
        nb[to] = nb.pop(sq)
        if kind == "P" and "x" in san and not taken:
            nb.pop((to[0], sq[1]), None)
        if not in_check(nb, is_white):
            cands.append(sq)
    if len(cands) != 1:
        raise ValueError("%s: %d candidates" % (san, len(cands)))
    sq = cands[0]
    if kind == "P" and "x" in san and not taken:
        taken = b.pop((to[0], sq[1]))
    b[to] = b.pop(sq)
    if promo:
        b[to] = promo if is_white else promo.lower()
    new_ep = to if kind == "P" and abs(to[1] - sq[1]) == 2 else None
    return taken, new_ep


for name in sys.argv[1:]:
    L = open(os.path.join(here, "g-" + name + ".txt"), encoding="utf-8").read().split("\n")
    print("==", name, " | ".join(l for l in L if l.startswith("[") and any(k in l for k in ("White ", "Black ", "Date", "Event", "Site", "Result", "ECO"))))
    out = []
    b = start()
    ep = None
    count = 0
    bad = False
    for l in L:
        m = re.match(r"(\d+)(\.+) (\S+)\s+best (\S+)\s+loss\s+([\d.]+)\s*(\w*)\s+whiteWin ([\d.]+)", l)
        if not m:
            continue
        n, dots, san, best, loss, cls, ww = m.groups()
        is_white = dots == "."
        taken = ""
        if not bad:
            try:
                taken, ep = play(b, san, is_white, ep)
            except Exception as e:  # noqa
                bad = True
                out.append("<replay stopped: %s>" % e)
        t = (n + "." if is_white else "") + san
        if taken:
            t += "/" + taken.lower()
        if float(loss) >= 4:
            t += "{-" + loss.rstrip("0").rstrip(".") + " best " + best + "}"
        if not is_white:
            t += "[" + str(round(float(ww))) + "]"
        out.append(t)
        count += 1
        if not bad and not is_white and int(n) % EVERY == 0:
            out.append("\n   <" + fen(b) + ">\n  ")
    print(" ".join(out))
    if not bad:
        print("   END <" + fen(b) + "> plies", count)
