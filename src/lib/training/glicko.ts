/**
 * Glicko-2 for puzzle ratings (PLAN.md 6.3): each attempt is one rated game
 * between you and the puzzle, as Lichess treats it. Ratings are on the Glicko
 * scale; the maths happens on the Glicko-2 scale (divide by 173.7178).
 * Reference: Glickman, "Example of the Glicko-2 system" (2013).
 */

export interface GlickoRating {
  rating: number;
  rd: number;
  volatility: number;
}

export const DEFAULT_RATING: GlickoRating = { rating: 1200, rd: 350, volatility: 0.06 };

const SCALE = 173.7178;
const TAU = 0.5;
const EPS = 0.000001;
/** Keep some uncertainty so a rating can still move after hundreds of puzzles. */
const MIN_RD = 45;
const MAX_RD = 350;

const g = (phi: number) => 1 / Math.sqrt(1 + (3 * phi * phi) / (Math.PI * Math.PI));

/** Updates `player` after one game against `opponent`. score: 1 win, 0 loss, 0.5 draw. */
export function rate(player: GlickoRating, opponent: { rating: number; rd: number }, score: number): GlickoRating {
  const mu = (player.rating - 1500) / SCALE;
  const phi = player.rd / SCALE;
  const muJ = (opponent.rating - 1500) / SCALE;
  const phiJ = opponent.rd / SCALE;

  const gJ = g(phiJ);
  const e = 1 / (1 + Math.exp(-gJ * (mu - muJ)));
  const v = 1 / (gJ * gJ * e * (1 - e));
  const delta = v * gJ * (score - e);

  // New volatility (Illinois algorithm).
  const a = Math.log(player.volatility ** 2);
  const f = (x: number) => {
    const ex = Math.exp(x);
    return (ex * (delta * delta - phi * phi - v - ex)) / (2 * (phi * phi + v + ex) ** 2) - (x - a) / (TAU * TAU);
  };
  let A = a;
  let B: number;
  if (delta * delta > phi * phi + v) {
    B = Math.log(delta * delta - phi * phi - v);
  } else {
    let k = 1;
    while (f(a - k * TAU) < 0) k++;
    B = a - k * TAU;
  }
  let fA = f(A);
  let fB = f(B);
  for (let i = 0; i < 100 && Math.abs(B - A) > EPS; i++) {
    const C = A + ((A - B) * fA) / (fB - fA);
    const fC = f(C);
    if (fC * fB <= 0) {
      A = B;
      fA = fB;
    } else {
      fA /= 2;
    }
    B = C;
    fB = fC;
  }
  const sigma = Math.exp(A / 2);

  const phiStar = Math.sqrt(phi * phi + sigma * sigma);
  const phiNew = 1 / Math.sqrt(1 / (phiStar * phiStar) + 1 / v);
  const muNew = mu + phiNew * phiNew * gJ * (score - e);

  return {
    rating: Math.round(muNew * SCALE + 1500),
    rd: Math.round(Math.min(MAX_RD, Math.max(MIN_RD, phiNew * SCALE))),
    volatility: Math.min(0.1, sigma),
  };
}

/** Chance of solving a puzzle of `puzzleRating` at your rating. */
export function expectedScore(player: GlickoRating, puzzle: { rating: number; rd: number }): number {
  const mu = (player.rating - 1500) / SCALE;
  const muJ = (puzzle.rating - 1500) / SCALE;
  return 1 / (1 + Math.exp(-g(puzzle.rd / SCALE) * (mu - muJ)));
}

/** A rating is provisional until it has settled. */
export function isProvisional(r: GlickoRating): boolean {
  return r.rd > 110;
}
