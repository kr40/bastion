import type { AnalysedPly, Color } from "./types";

/** Lichess win-probability formula: centipawns (side to move) to 0-100. */
export function winPercent(cp: number): number {
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
}

/** Lichess per-move accuracy from win-probability points lost. */
export function moveAccuracy(loss: number): number {
  const raw = 103.1668100711649 * Math.exp(-0.04354415386753951 * loss) - 3.166924740191411;
  return Math.min(100, Math.max(0, raw));
}

/**
 * Game accuracy for one side: the mean of the arithmetic and harmonic means of
 * per-move accuracy. The harmonic mean lets big mistakes weigh more.
 */
export function gameAccuracy(plies: (Pick<AnalysedPly, "loss"> & { mover?: Color })[], side: Color): number {
  const own = plies.filter((p, i) => (p.mover ?? (i % 2 === 0 ? "white" : "black")) === side);
  if (own.length === 0) return 0;
  const accs = own.map((p) => moveAccuracy(p.loss));
  const arithmetic = accs.reduce((a, b) => a + b, 0) / accs.length;
  const harmonic = accs.length / accs.reduce((a, b) => a + 1 / Math.max(b, 1), 0);
  return Math.round((arithmetic + harmonic) / 2);
}

/**
 * Each side's accuracy over the moves that have a score so far, to one decimal place, from White's
 * winning chances after each move (0 to 100). The same sum as a full review's accuracy; null for a
 * side that has not had a move scored yet. A game that is still being played has an accuracy "so far".
 */
export function accuracySoFar(whiteWin: number[]): { white: number | null; black: number | null } {
  const of = (side: Color) => {
    const accs: number[] = [];
    whiteWin.forEach((after, i) => {
      if ((i % 2 === 0 ? "white" : "black") !== side || !Number.isFinite(after)) return;
      const before = i === 0 ? 50 : whiteWin[i - 1];
      if (!Number.isFinite(before)) return;
      accs.push(moveAccuracy(Math.max(0, side === "white" ? before - after : after - before)));
    });
    if (accs.length === 0) return null;
    const arithmetic = accs.reduce((a, b) => a + b, 0) / accs.length;
    const harmonic = accs.length / accs.reduce((a, b) => a + 1 / Math.max(b, 1), 0);
    return Math.round(((arithmetic + harmonic) / 2) * 10) / 10;
  };
  return { white: of("white"), black: of("black") };
}

/** Plain-language description of who is better, from one player's view. */
export function describeAdvantage(whiteWin: number, perspective: Color): string {
  const mine = perspective === "white" ? whiteWin : 100 - whiteWin;
  if (mine >= 99.5) return "You're winning";
  if (mine <= 0.5) return "Your opponent is winning";
  if (mine >= 85) return "You're winning";
  if (mine >= 66) return "You're clearly better";
  if (mine >= 56) return "You're a little better";
  if (mine > 44) return "About equal";
  if (mine > 34) return "Your opponent is a little better";
  if (mine > 15) return "Your opponent is clearly better";
  return "Your opponent is winning";
}

/** Neutral version for positions that aren't the player's own game. */
export function describeAdvantageNeutral(whiteWin: number): string {
  if (whiteWin > 44 && whiteWin < 56) return "About equal";
  const side = whiteWin >= 50 ? "White" : "Black";
  const share = whiteWin >= 50 ? whiteWin : 100 - whiteWin;
  if (share >= 85) return `${side} is winning`;
  if (share >= 66) return `${side} is clearly better`;
  return `${side} is a little better`;
}

/** Plain words for an engine line, including forced mates. */
export function describeEval(line: { whiteWin: number; mate: number | null }): string {
  if (line.mate !== null && line.mate !== 0) {
    const side = line.mate > 0 ? "White" : "Black";
    const n = Math.abs(line.mate);
    return n === 1 ? `${side} has checkmate in one` : `${side} can force checkmate in ${n}`;
  }
  return describeAdvantageNeutral(line.whiteWin);
}

/** "13…" or "13." prefix for a ply index (0-based). */
export function moveNumberLabel(plyIndex: number): string {
  const n = Math.floor(plyIndex / 2) + 1;
  return plyIndex % 2 === 0 ? `${n}.` : `${n}…`;
}
