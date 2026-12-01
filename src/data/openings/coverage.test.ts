import { readFileSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { START_FEN, positionKey, replaySan } from "@/lib/chess/position";
import { OPENINGS } from "./index";

/**
 * The measure (PLAN-10, G4): is this line in the app? Every chapter of every opening lesson is
 * replayed and each position it passes through is remembered. A line is "in" when its last position
 * is one of them, whatever lesson it sits in and whatever the move order was.
 *
 *   COVER=1 npx vitest run src/data/openings/coverage.test.ts --disable-console-intercept
 *   COVER=1 ASK="e4 c5 Bc4" npx vitest run src/data/openings/coverage.test.ts --disable-console-intercept
 *   COVER=1 LINES=some/list.txt OUT=some/result.txt npx vitest run src/data/openings/coverage.test.ts
 *   COVER=1 NAMES=1 OUT=families.txt npx vitest run src/data/openings/coverage.test.ts
 *
 * With NAMES=1 the measure is taken against the app's own table of opening names (names.json, about
 * 3,900 named positions): it lists every family of names (the part before the colon) that no lesson
 * passes through at all, with its shortest named position.
 *
 * The list (default: coverage-lines.txt beside this file) has one line each: kind|name|moves in SAN.
 * Lines starting with # are comments. Lesson names alone are a poor measure: many lines live inside
 * a lesson with another name.
 */

type Where = { lesson: string; chapter: string };

function positionsInTheApp(): Map<string, Where> {
  const seen = new Map<string, Where>();
  for (const o of OPENINGS) {
    for (const c of o.chapters) {
      const steps = replaySan(START_FEN, c.line.map((s) => s.san));
      for (const s of steps) {
        const key = positionKey(s.fen);
        if (!seen.has(key)) seen.set(key, { lesson: o.name, chapter: c.title });
      }
    }
  }
  return seen;
}

function lastKey(moves: string[]): string | null {
  try {
    const steps = replaySan(START_FEN, moves);
    if (steps.length !== moves.length) return null;
    return positionKey(steps[steps.length - 1].fen);
  } catch {
    return null;
  }
}

describe.skipIf(!process.env.COVER || !process.env.NAMES)("the measure: opening families no lesson passes through", () => {
  it("lists them", () => {
    const seen = positionsInTheApp();
    const names = JSON.parse(readFileSync("src/data/openings/names.json", "utf8")) as Record<string, { e: string; n: string; p: number }>;
    const families = new Map<string, { total: number; inApp: number; first: { key: string; n: string; e: string; p: number } }>();
    let covered = 0;
    for (const [key, v] of Object.entries(names)) {
      const family = v.n.split(":")[0];
      const f = families.get(family) ?? { total: 0, inApp: 0, first: { key, ...v } };
      f.total++;
      if (seen.has(key)) {
        f.inApp++;
        covered++;
      }
      if (v.p < f.first.p) f.first = { key, ...v };
      families.set(family, f);
    }
    const none = [...families.entries()].filter(([, f]) => f.inApp === 0).sort((a, b) => b[1].total - a[1].total);
    const out = [
      `${Object.keys(names).length} named positions, ${covered} passed through by a lesson. ${families.size} families, ${none.length} with no lesson.`,
      ...none.map(([name, f]) => `${f.total}	${f.first.e}	ply ${f.first.p}	${name}	${f.first.key}`),
    ];
    if (process.env.OUT) writeFileSync(process.env.OUT, out.join("\n") + "\n");
    else console.log(out.join("\n"));
  });
});

describe.skipIf(!process.env.COVER || !!process.env.NAMES)("the measure: is this line in the app", () => {
  it("looks up every line of the list by its last position", () => {
    const seen = positionsInTheApp();
    const ask = process.env.ASK;
    const path = process.env.LINES ?? "src/data/openings/coverage-lines.txt";
    const rows = ask
      ? [`?|asked|${ask}`]
      : readFileSync(path, "utf8").split(/\r?\n/).filter((l) => l.trim() && !l.startsWith("#"));
    const out: string[] = [];
    const bad: string[] = [];
    let inApp = 0;
    for (const row of rows) {
      const [kind, name, moves] = row.split("|");
      const key = lastKey((moves ?? "").trim().split(/\s+/));
      if (!key) {
        bad.push(`${name}: ${moves}`);
        out.push(`BAD ${kind} ${name}`);
        continue;
      }
      const where = seen.get(key);
      if (where) {
        inApp++;
        out.push(`yes ${kind} ${name}  <- ${where.lesson} / ${where.chapter}`);
      } else {
        out.push(`NO  ${kind} ${name}`);
      }
    }
    out.push(`${inApp} of ${rows.length} in the app, ${rows.length - inApp - bad.length} not, ${bad.length} could not be replayed. ${seen.size} positions in ${OPENINGS.length} lessons.`);
    if (process.env.OUT) writeFileSync(process.env.OUT, out.join("\n") + "\n");
    else console.log(out.join("\n"));
    // A line that cannot be replayed is a mistake in the list, not a gap in the app.
    expect(bad).toEqual([]);
  });
});
