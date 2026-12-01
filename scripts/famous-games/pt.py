"""Patch helpers that do not care whether a file has LF or CRLF line endings.
Use:  import sys; sys.path.insert(0, SCRATCH); from pt import load, save, one
"""
import io

_crlf = {}


def load(p):
    s = io.open(p, encoding="utf-8", newline="").read()
    _crlf[p] = "\r\n" in s
    return s.replace("\r\n", "\n")


def save(p, s):
    if _crlf.get(p):
        s = s.replace("\n", "\r\n")
    io.open(p, "w", encoding="utf-8", newline="").write(s)


def one(s, a, b):
    assert s.count(a) == 1, (s.count(a), a[:80])
    return s.replace(a, b)
