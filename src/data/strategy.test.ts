import { describe, expect, it } from "vitest";
import { playUci, sideToMove, validateFen } from "@/lib/chess/position";
import { createNodeEngine } from "@/lib/engine/node";
import type { Engine } from "@/lib/engine/types";
import { LESSON_FOR_KIND, STRATEGY_LESSONS, strategyLesson } from "./strategy";

describe("strategy course (PLAN-3 phase 25)", () => {
  it("has unique lesson ids, and every Insights link points at a lesson", () => {
    const ids = STRATEGY_LESSONS.map((l) => l.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of Object.values(LESSON_FOR_KIND)) expect(strategyLesson(id), id).not.toBeNull();
  });

  for (const lesson of STRATEGY_LESSONS) {
    it(`${lesson.id}: legal positions and moves, one right answer per question, something to do on the board`, () => {
      // A lesson has something to do on the board, unless it says it is one to read; then it has at least two things to read.
      if (lesson.reading) expect(lesson.steps.length).toBeGreaterThanOrEqual(2);
      else expect(lesson.steps.some((s) => s.kind !== "read")).toBe(true);
      for (const s of lesson.steps) {
        if (s.kind === "read") {
          if (s.fen) expect("error" in validateFen(s.fen)).toBe(false);
          continue;
        }
        expect("error" in validateFen(s.fen), s.fen).toBe(false);
        if (s.kind === "find") for (const m of s.answers) expect(playUci(s.fen, m), `${lesson.id} ${m}`).not.toBeNull();
        if (s.kind === "choose") {
          expect(s.options.filter((o) => o.right)).toHaveLength(1);
          for (const o of s.options) expect(playUci(s.fen, o.move), `${lesson.id} ${o.move}`).not.toBeNull();
        }
      }
    });
  }
});

/** The engine's score for the side to move, in pawns (mates as 99). */
async function score(engine: Engine, fen: string): Promise<{ best: string; pawns: number }> {
  const r = await engine.analyse(fen, { depth: 18, multiPv: 1, movetime: 8000 });
  const l = r!.lines[0];
  // Engine scores are from White's side; this turns them to the side to move's.
  const sign = sideToMove(fen) === "white" ? 1 : -1;
  return { best: l?.pv[0] ?? "", pawns: !l ? 0 : l.mate != null ? (l.mate > 0 ? 99 : -99) * sign : (sign * (l.cp ?? 0)) / 100 };
}

/** The score after a move, still from the mover's side. */
async function after(engine: Engine, fen: string, move: string): Promise<number> {
  const next = playUci(fen, move)!;
  return -(await score(engine, next)).pawns;
}

// By hand only (npm run validate:lessons).
describe.skipIf(!process.env.VALIDATE)("strategy course, engine-checked", () => {
  it("every answer is what the engine says", async () => {
    const engine = createNodeEngine("lite-single");
    await engine.whenReady();
    const problems: string[] = [];
    try {
      for (const lesson of STRATEGY_LESSONS) {
        for (const s of lesson.steps) {
          if (s.kind === "find") {
            const top = await score(engine, s.fen);
            if (!s.answers.includes(top.best)) problems.push(`${lesson.id} ${s.fen}: the engine's best is ${top.best}, the answers are ${s.answers.join(", ")}`);
            // The engine's own first choice needs no second look; any other accepted move must be within half a pawn of it.
            for (const m of s.answers) {
              if (m === top.best) continue;
              const loss = top.pawns - (await after(engine, s.fen, m));
              if (loss > 0.5) problems.push(`${lesson.id} ${s.fen}: ${m} is ${loss.toFixed(2)} worse than ${top.best}`);
            }
          }
          if (s.kind === "choose") {
            const top = await score(engine, s.fen);
            const right = s.options.find((o) => o.right)!;
            const r = await after(engine, s.fen, right.move);
            if (right.move !== top.best && top.pawns - r > 0.4) problems.push(`${lesson.id}: the right option ${right.move} is ${(top.pawns - r).toFixed(2)} worse than ${top.best}`);
            for (const o of s.options.filter((x) => !x.right)) {
              const worse = r - (await after(engine, s.fen, o.move));
              if (worse < 0.25) problems.push(`${lesson.id}: ${o.move} is only ${worse.toFixed(2)} worse than the right option`);
            }
          }
          if (s.kind === "play") {
            const top = await score(engine, s.fen);
            if (top.pawns < 4) problems.push(`${lesson.id}: the position to play out starts at only ${top.pawns.toFixed(1)}`);
          }
        }
      }
    } finally {
      engine.destroy();
    }
    expect(problems).toEqual([]);
  }, 1_200_000);
});
