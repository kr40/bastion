/**
 * Clock times from a game's PGN (PLAN-3 phase 30, stored per game since
 * PLAN-4 phase 32 so a whole history isn't re-read on every page).
 */

/** Seconds on the clock after each ply, from Chess.com and Lichess [%clk] comments; null when a game hasn't got one per move. */
export function clocksOf(pgn: string, plies: number): number[] | null {
  const out: number[] = [];
  for (const m of pgn.matchAll(/\[%clk (\d+):(\d+):(\d+(?:\.\d+)?)\]/g)) out.push(Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]));
  return out.length === plies && plies > 0 ? out : null;
}

/** Seconds as a clock: "1:32:05", "4:07", and with tenths under ten seconds where they are known ("0:07.3"). */
export function clockText(seconds: number): string {
  const t = Math.max(0, seconds);
  if (t < 10 && !Number.isInteger(t)) return `0:0${t.toFixed(1)}`;
  const s = Math.floor(t);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}

/** The time a move took, from the clocks after each ply and the increment: "9s", "1:05". Nothing for a side's first move. */
export function tookText(clocks: number[] | null | undefined, i: number, increment: number): string | undefined {
  if (!clocks || i < 2 || clocks[i] === undefined) return undefined;
  const t = Math.max(0, Math.round(clocks[i - 2] - clocks[i] + increment));
  return t < 60 ? `${t}s` : t < 3600 ? `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}` : clockText(t);
}

/** Base and increment in seconds, from the PGN's TimeControl header ("180", "180+2"). */
export function timeControlOf(pgn: string): { base: number; inc: number } | null {
  const m = pgn.match(/\[TimeControl "(\d+)(?:\+(\d+))?"\]/);
  return m ? { base: Number(m[1]), inc: Number(m[2] ?? 0) } : null;
}

/** What one game's clock says about you, small enough to store with the game. */
export interface ClockSummary {
  /** Seconds you spent on each of your moves, in order. */
  spent: number[];
  /** Which of your moves (indexes into `spent`) were mistakes or blunders; null until the game is analysed. */
  mistakes: number[] | null;
  /** Your clock after your 20th and 30th moves. */
  at20: number | null;
  at30: number | null;
  /** Your lowest clock in the game. */
  lowest: number | null;
}

/**
 * The clock summary of a game for the side you played. `mistakeAt(ply)` says
 * whether the move at that ply was a mistake or blunder, when the game has
 * been analysed. Null when the PGN has no clock for every move.
 */
export function clockSummary(pgn: string, plies: number, youMoveFirst: boolean, mistakeAt: ((ply: number) => boolean) | null): ClockSummary | null {
  const clocks = clocksOf(pgn, plies);
  const tc = timeControlOf(pgn);
  if (!clocks || !tc) return null;
  const spent: number[] = [];
  const mistakes: number[] = [];
  let at20: number | null = null;
  let at30: number | null = null;
  let lowest = Infinity;
  let prev = tc.base;
  for (let i = youMoveFirst ? 0 : 1; i < clocks.length; i += 2) {
    const n = spent.length + 1;
    spent.push(Math.max(0, Math.round((prev - clocks[i] + (n > 1 ? tc.inc : 0)) * 10) / 10));
    if (mistakeAt?.(i)) mistakes.push(n - 1);
    prev = clocks[i];
    lowest = Math.min(lowest, clocks[i]);
    if (n === 20) at20 = clocks[i];
    if (n === 30) at30 = clocks[i];
  }
  return { spent, mistakes: mistakeAt ? mistakes : null, at20, at30, lowest: lowest === Infinity ? null : lowest };
}
