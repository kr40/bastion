"""wire.py FILE_STEM EXPORT [to_come] : adds a famous-games file to the joined list, and sets GAMES_TO_COME."""
import sys
sys.path.insert(0, __file__.rsplit("\\", 1)[0].rsplit("/", 1)[0])
from pt import load, save, one
stem, export = sys.argv[1], sys.argv[2]
p = "src/data/famous-games.ts"
s = load(p)
if export not in s:
    imports = [l for l in s.split("\n") if l.startswith("import { LIST_GAMES_")]
    last = imports[-1]
    s = one(s, last, last + '\nimport { %s } from "./%s";' % (export, stem))
    joined = [l for l in s.split("\n") if l.startswith("export const FAMOUS_GAMES")][0]
    s = one(s, joined, joined.replace("];", ", ...%s];" % export))
    save(p, s)
if len(sys.argv) > 3:
    p = "src/data/syllabus.ts"
    s = load(p)
    import re
    s2 = re.sub(r"export const GAMES_TO_COME = \d+;", "export const GAMES_TO_COME = %s;" % sys.argv[3], s)
    assert s2 != s or ("= %s;" % sys.argv[3]) in s
    save(p, s2)
print("wired", export)
