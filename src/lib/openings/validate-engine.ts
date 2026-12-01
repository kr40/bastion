import { positionKey } from "@/lib/chess/position";
import type { Engine } from "@/lib/engine/types";
import type { Opening } from "./types";
import { chapterPositions, moverAt, type Problem } from "./validate";

/**
 * Engine checks for lessons (PLAN.md 6.2):
 * - every move the learner is taught is close to the engine's best
 *   (looser for gambit offers and trap bait, which are marked `dubious`);
 * - every opponent move marked as a mistake really is one;
 * - the learner isn't worse at the end of a normal lesson.
 */

export const LIMITS = {
  /** Win-% points a taught move may lose against the best move. */
  normal: 8,
  play: 12,
  dubious: 25,
  /** An opponent "mistake" must lose at least this much (or allow mate). */
  mistakeAtLeast: 12,
  /** Learner's winning chances at the end of a main/face/avoid lesson. */
  endAtLeast: 38,
  /**
   * How far the engine's figure for one move wanders from run to run: it depends on what the engine
   * analysed just before, and that order changes whenever a chapter is added anywhere. Measured on
   * 27 November 2026 with nothing else running: 8.1 and 8.3 for book moves that had passed at 8 or
   * under. A figure counts as over a limit only when it is over by more than this.
   */
  noise: 0.5,
};

interface Eval {
  whiteWin: number;
  mate: number | null;
  best: string | undefined;
}

export interface MoveReport {
  where: string;
  san: string;
  learner: boolean;
  loss: number;
  best: string | undefined;
}

export async function engineProblems(
  openings: Opening[],
  engines: Engine[],
  depth = 18,
): Promise<{ problems: Problem[]; report: MoveReport[]; positions: number }> {
  // Collect every distinct position first, then analyse them across the pool.
  const all = new Map<string, string>();
  for (const o of openings) for (const c of o.chapters) for (const fen of chapterPositions(c).fens) all.set(positionKey(fen), fen);
  const evals = new Map<string, Eval>();
  const queue = [...all.entries()];
  let next = 0;
  await Promise.all(
    engines.map(async (e) => {
      while (next < queue.length) {
        const [key, fen] = queue[next++];
        const r = await e.analyse(fen, { depth });
        const l = r?.lines[0];
        evals.set(key, { whiteWin: l?.whiteWin ?? 50, mate: l?.mate ?? null, best: l?.pv[0] });
      }
    }),
  );

  const problems: Problem[] = [];
  const report: MoveReport[] = [];
  for (const o of openings) {
    for (const c of o.chapters) {
      const where = `${o.slug}/${c.id}`;
      const { fens, ucis } = chapterPositions(c);
      const ev = (i: number) => evals.get(positionKey(fens[i]))!;
      c.line.forEach((s, i) => {
        const mover = moverAt(fens, i);
        const before = ev(i);
        const after = ev(i + 1);
        const sideWin = (e: Eval) => (mover === "white" ? e.whiteWin : 100 - e.whiteWin);
        const isBest = before.best === ucis[i] || (before.best && sameCastle(before.best, ucis[i]));
        const loss = isBest ? 0 : Math.max(0, Math.round((sideWin(before) - sideWin(after)) * 10) / 10);
        const learner = mover === c.side;
        report.push({ where, san: s.san, learner, loss, best: before.best });
        if (learner && i >= c.known) {
          const limit = s.dubious ? LIMITS.dubious : c.kind === "play" ? LIMITS.play : LIMITS.normal;
          if (loss > limit + LIMITS.noise) problems.push({ where, message: `${s.san} loses ${loss} win-% points (limit ${limit}); engine prefers ${before.best}` });
        }
        if (s.mistake) {
          const allowsMate = after.mate !== null && (mover === "white" ? after.mate < 0 : after.mate > 0);
          if (loss < LIMITS.mistakeAtLeast - LIMITS.noise && !allowsMate) problems.push({ where, message: `${s.san} is marked a mistake but only loses ${loss}` });
        }
      });
      const end = ev(fens.length - 1);
      const learnerEnd = c.side === "white" ? end.whiteWin : 100 - end.whiteWin;
      const strict = c.kind === "main" || c.kind === "face" || c.kind === "avoid";
      if (strict && learnerEnd < LIMITS.endAtLeast - LIMITS.noise) {
        problems.push({ where, message: `the learner ends the lesson worse off (${Math.round(learnerEnd)}% winning chances)` });
      }
      if (c.kind === "spring" && learnerEnd < 60 - LIMITS.noise && c.claim !== "mate") {
        problems.push({ where, message: `the trap doesn't leave the learner clearly better (${Math.round(learnerEnd)}%)` });
      }
    }
  }
  return { problems, report, positions: all.size };
}

/** Chessops writes castling as king-takes-rook; engines may write e1g1. */
function sameCastle(a: string, b: string): boolean {
  const pairs: Record<string, string> = { e1g1: "e1h1", e1c1: "e1a1", e8g8: "e8h8", e8c8: "e8a8" };
  return pairs[a] === b || pairs[b] === a;
}
