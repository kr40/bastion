import { describe, expect, it } from "vitest";
import { gameEnd, playUci, sideToMove } from "@/lib/chess/position";
import { createNodeEngine } from "@/lib/engine/node";
import type { Engine } from "@/lib/engine/types";
import THEMES from "@/lib/training/themes.json";
import { BASICS_ITEMS } from "./basics";
import { TACTIC_LESSONS } from "./tactics";

/** The position after each move of a line; throws on an illegal move. */
function replay(fen: string, line: string[]): string[] {
  const fens = [fen];
  for (const m of line) {
    const next = playUci(fens.at(-1)!, m);
    if (!next) throw new Error(`illegal move ${m} in ${fens.at(-1)}`);
    fens.push(next);
  }
  return fens;
}

describe("tactic lessons", () => {
  it("cover every theme that isn't a named mate, once each", () => {
    const withMateLesson = new Set(BASICS_ITEMS.flatMap((i) => (i.kind === "mate" && i.theme ? [i.theme] : [])));
    const lessons = TACTIC_LESSONS.map((l) => l.theme);
    expect(new Set(lessons).size).toBe(lessons.length);
    // A theme of the group "other" is a way of sorting puzzles (a phase, a goal, a length, where it was played): nothing to teach.
    for (const t of THEMES) if (t.group !== "other") expect(lessons.includes(t.key) || withMateLesson.has(t.key), t.key).toBe(true);
    // A lesson with a name of its own is not a puzzle theme, and says which theme's puzzles come nearest.
    for (const l of TACTIC_LESSONS) {
      expect(THEMES.some((t) => t.key === l.theme), l.theme).toBe(!l.title);
      if (l.title) expect(THEMES.some((t) => t.key === l.puzzles), `${l.theme}: ${l.puzzles}`).toBe(true);
      if (l.title) expect(l.level, l.theme).toBeTruthy();
    }
  });

  for (const lesson of TACTIC_LESSONS) {
    it(`${lesson.theme}: says what it is and how to spot it`, () => {
      expect(lesson.what.length).toBeGreaterThan(40);
      expect(lesson.spot.length).toBeGreaterThanOrEqual(2);
      expect(lesson.examples.length > 0 || !!lesson.more, "an example, or somewhere to go").toBe(true);
    });
    lesson.examples.forEach((ex, n) => {
      it(`${lesson.theme}, example ${n + 1}: the line is legal and ends as the note says`, () => {
        // You move first and last.
        expect(ex.line.length % 2).toBe(1);
        const fens = replay(ex.fen, ex.line);
        for (const other of ex.also ?? []) expect(playUci(ex.fen, other), other).not.toBeNull();
        if (ex.claim === "mate") expect(gameEnd(fens.at(-1)!)?.kind).toBe("checkmate");
        // A draw is claimed for the side that was losing: the line must not end in a mate either way.
        if (ex.claim === "draws") expect(gameEnd(fens.at(-1)!)?.kind).not.toBe("checkmate");
        expect(ex.note.length).toBeGreaterThan(40);
      });
    });
  }
});

/** The score for the side to move, in pawns (99 for a forced mate). */
async function score(engine: Engine, fen: string): Promise<{ best: string; pawns: number }> {
  const r = await engine.analyse(fen, { depth: 18, multiPv: 1, movetime: 6000 });
  const l = r!.lines[0];
  const sign = sideToMove(fen) === "white" ? 1 : -1;
  return { best: l?.pv[0] ?? "", pawns: !l ? 0 : l.mate != null ? (l.mate > 0 ? 99 : -99) * sign : (sign * (l.cp ?? 0)) / 100 };
}

// Engine validation: npm run validate:lessons.
describe.skipIf(!process.env.VALIDATE)("tactic lessons, engine-checked", () => {
  it("every example's first move is as good as the engine's, and wins what the note says", async () => {
    const engine = createNodeEngine("lite-single");
    await engine.whenReady();
    const problems: string[] = [];
    try {
      for (const lesson of TACTIC_LESSONS) {
        for (const [n, ex] of lesson.examples.entries()) {
          const name = `${lesson.theme} ${n + 1}`;
          const before = await score(engine, ex.fen);
          // The lesson's move must be the engine's, or within half a pawn of it (any mate counts as best).
          // Other first moves the lesson accepts only have to win clearly.
          for (const first of [ex.line[0], ...(ex.also ?? [])]) {
            if (first === before.best) continue;
            const next = playUci(ex.fen, first)!;
            const mine = gameEnd(next)?.kind === "checkmate" ? 99 : -(await score(engine, next)).pawns;
            const need = first === ex.line[0] ? Math.min(before.pawns, 20) - 0.5 : ex.claim === "draws" ? -0.5 : 3;
            if (mine < need) problems.push(`${name}: ${first} scores ${mine.toFixed(1)}, the engine's ${before.best} scores ${before.pawns.toFixed(1)}`);
          }
          // After the whole line, you are clearly winning: at least three pawns' worth better than level.
          const end = replay(ex.fen, ex.line).at(-1)!;
          if (gameEnd(end)?.kind !== "checkmate") {
            const after = -(await score(engine, end)).pawns;
            // A saved draw: level at the end, and nothing better was there at the start.
            if (ex.claim === "draws") {
              if (after < -0.5) problems.push(`${name}: after the line the score is ${after.toFixed(1)}, not a draw`);
              if (before.pawns > 0.5) problems.push(`${name}: the side to move is not in trouble (${before.pawns.toFixed(1)}), so a draw is no rescue`);
            } else if (after < 3) problems.push(`${name}: after the line the score is only ${after.toFixed(1)}`);
          }
        }
      }
    } finally {
      engine.destroy();
    }
    expect(problems).toEqual([]);
  }, 600_000);
});
