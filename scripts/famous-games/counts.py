"""counts.py GAMES TO_COME ["bullet line for HISTORY"] : the numbers of famous games in README, LESSONS-CLOSED and HISTORY."""
import re, sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pt import load, save
games, to_come = int(sys.argv[1]), int(sys.argv[2])
total = 484 + games

def sub(pattern, repl, text):
    new, n = re.subn(pattern, repl, text)
    assert n == 1, (pattern, n)
    return new

p = "README.md"
s = load(p)
s = sub(r"every lesson in the app \(\d[\d,]*\)", "every lesson in the app (%d)" % total, s)
s = sub(r"\*\*Games you must know:\*\* \d+ famous games", "**Games you must know:** %d famous games" % games, s)
save(p, s)
p = "docs/LESSONS-CLOSED.md"
s = load(p)
s = sub(r"\| Famous games \| \d+, with \d+ still to add \|", "| Famous games | %d, with %d still to add |" % (games, to_come), s)
s = sub(r"\| Lessons on the map \| \d+ \|", "| Lessons on the map | %d |" % total, s)
s = sub(r"\d+ games are in the app and \d+ are still to add", "%d games are in the app and %d are still to add" % (games, to_come), s)
save(p, s)
p = "docs/HISTORY.md"
s = load(p)
s = sub(r"\*\*Where it stands:\*\* \d+ games in the app, \d+ still to add\.", "**Where it stands:** %d games in the app, %d still to add." % (games, to_come), s)
if len(sys.argv) > 3:
    mark = "<!-- games-added -->"
    assert s.count(mark) == 1
    s = s.replace(mark, "- " + sys.argv[3] + "\n" + mark)
save(p, s)
print("counts", games, to_come, total)
