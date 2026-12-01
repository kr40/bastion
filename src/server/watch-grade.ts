import "server-only";
import { buildReview } from "@/lib/analysis/review";
import type { PositionEval } from "@/lib/analysis/types";
import { START_FEN, gameEnd, gamePositions, positionKey, replaySan } from "@/lib/chess/position";
import type { MoveKind } from "@/lib/chess/types";
import { createNodeEngine } from "@/lib/engine/node";
import type { Engine } from "@/lib/engine/types";
import { openingOfLine } from "./openings/names";

/**
 * Grades a game while it is being watched (PLAN-6, Watch): every move gets the same sign a review
 * gives it (book, best, excellent, good, inaccuracy, mistake, blunder and the rest), a few moves
 * at a time, so the signs appear in the move list as the game goes on.
 *
 * Nothing is stored: the evaluations are kept in memory while the app runs, and the game is not
 * added to your games. Two small engines on this computer do the work, at a modest depth, in
 * bursts of a few seconds; asking again carries on from where the last burst stopped. "Review
 * this game" is still the full analysis.
 */
const DEPTH = 14;
const BURST_MS = 3500;

interface Grader {
  engines: Engine[] | null;
  starting: Promise<Engine[]> | null;
  evals: Map<string, PositionEval>;
  busy: boolean;
  /** The positions on the small boards of a round, looked at more briefly than a game's own moves. */
  quick?: Map<string, PositionEval>;
}
const g: Grader = ((globalThis as unknown as { __outpostGrader?: Grader }).__outpostGrader ??= { engines: null, starting: null, evals: new Map(), busy: false });

async function engines(): Promise<Engine[]> {
  if (g.engines?.every((e) => e.alive)) return g.engines;
  if (g.engines) {
    g.engines.forEach((e) => e.destroy());
    g.engines = null;
  }
  if (!g.starting) {
    g.starting = (async () => {
      const list = [createNodeEngine("lite-single"), createNodeEngine("lite-single")];
      try {
        await Promise.all(list.map((e) => e.whenReady()));
        g.engines = list;
        return list;
      } catch (err) {
        list.forEach((e) => e.destroy());
        throw err;
      } finally {
        g.starting = null;
      }
    })();
  }
  return g.starting;
}

function terminal(fen: string): PositionEval | null {
  const end = gameEnd(fen);
  if (!end) return null;
  if (end.kind === "checkmate") return { cp: null, mate: 0, whiteWin: end.winner === "white" ? 100 : 0, depth: 0, pv: [] };
  return { cp: 0, mate: null, whiteWin: 50, depth: 0, pv: [] };
}

export interface LiveGrades {
  /** The sign of each move, in order, for as many moves from the start as have been looked at. */
  kinds: MoveKind[];
  /** White's winning chances after each of those moves, for the evaluation bar when stepping back. */
  whiteWin: number[];
  /** How many moves the game has: when `kinds` is as long, the grading is complete. */
  total: number;
}

/** The signs for a game given as SAN moves from the usual starting position. */
export async function gradeLine(sans: string[]): Promise<LiveGrades | null> {
  let ucis: string[];
  try {
    ucis = replaySan(START_FEN, sans.slice(0, 400)).map((m) => m.uci);
  } catch {
    return null;
  }
  const fens = gamePositions(START_FEN, ucis);
  const have = (fen: string) => g.evals.get(positionKey(fen)) ?? terminal(fen);

  // One burst at a time: a second request while one is running just reports what is known.
  if (!g.busy) {
    g.busy = true;
    try {
      const pool = await engines();
      const until = Date.now() + BURST_MS;
      // In order from the start, so that the graded part is always an unbroken run of moves.
      const todo = fens.filter((f) => !have(f));
      let next = 0;
      await Promise.all(
        pool.map(async (engine) => {
          while (next < todo.length && Date.now() < until) {
            const fen = todo[next++];
            const r = await engine.analyse(fen, { depth: DEPTH, multiPv: 1, movetime: 1200 }).catch(() => null);
            const l = r?.lines.find((x) => x.multipv === 1) ?? r?.lines[0];
            if (l) g.evals.set(positionKey(fen), { cp: l.cp, mate: l.mate, whiteWin: l.whiteWin, depth: l.depth || DEPTH, pv: l.pv.slice(0, 10) });
          }
        }),
      );
      // Kept small: the positions of a few dozen games.
      if (g.evals.size > 12_000) for (const k of [...g.evals.keys()].slice(0, 4000)) g.evals.delete(k);
    } catch {
      // No engine: the list stays without signs.
    } finally {
      g.busy = false;
    }
  }

  // The unbroken run of positions known from the start.
  const positions: PositionEval[] = [];
  for (const f of fens) {
    const e = have(f);
    if (!e) break;
    positions.push(e);
  }
  const graded = Math.max(0, positions.length - 1);
  if (graded === 0) return { kinds: [], whiteWin: [], total: ucis.length };
  const moves = ucis.slice(0, graded);
  const review = buildReview({
    startFen: START_FEN,
    moves,
    positions,
    playerColor: null,
    bookPlies: null,
    theoryPlies: openingOfLine(START_FEN, moves)?.plies ?? 0,
    white: "White",
    black: "Black",
    result: "*",
    termination: null,
  });
  return { kinds: review.plies.map((p) => p.kind ?? "good"), whiteWin: review.plies.map((p) => p.whiteWin), total: ucis.length };
}

/** How a board of a round stands: the engine's score from White's side, and White's winning chances. */
export interface BoardEval {
  cp: number | null;
  mate: number | null;
  whiteWin: number;
}

/**
 * The evaluation of the position on each board of a round, for the bar beside the small boards: a
 * glance says how every game stands. Worked out on this computer, briefly (the boards change every
 * few seconds), by the same two small engines that grade a game. A position not reached in this
 * burst answers null and is done on the next asking; nothing is stored.
 */
export async function evalBoards(fens: string[]): Promise<(BoardEval | null)[]> {
  const quick = (g.quick ??= new Map());
  const key = (fen: string) => {
    try {
      return positionKey(fen);
    } catch {
      return null;
    }
  };
  const have = (fen: string): PositionEval | null => {
    const k = key(fen);
    if (!k) return null;
    try {
      return g.evals.get(k) ?? quick.get(k) ?? terminal(fen);
    } catch {
      return null;
    }
  };
  if (!g.busy) {
    g.busy = true;
    try {
      const pool = await engines();
      const until = Date.now() + 2500;
      // In the order of the boards: the top boards first when there are more than one burst can do.
      const todo = [...new Set(fens)].filter((f) => key(f) && !have(f));
      let next = 0;
      await Promise.all(
        pool.map(async (engine) => {
          while (next < todo.length && Date.now() < until) {
            const fen = todo[next++];
            const r = await engine.analyse(fen, { depth: 12, multiPv: 1, movetime: 500 }).catch(() => null);
            const l = r?.lines.find((x) => x.multipv === 1) ?? r?.lines[0];
            if (l) quick.set(key(fen)!, { cp: l.cp, mate: l.mate, whiteWin: l.whiteWin, depth: l.depth || 12, pv: [] });
          }
        }),
      );
      if (quick.size > 4000) for (const k of [...quick.keys()].slice(0, 2000)) quick.delete(k);
    } catch {
      // No engine: the boards stay without a bar.
    } finally {
      g.busy = false;
    }
  }
  return fens.map((f) => {
    const e = have(f);
    return e ? { cp: e.cp, mate: e.mate, whiteWin: e.whiteWin } : null;
  });
}
