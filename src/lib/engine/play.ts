"use client";

import { getActiveEngine } from "./active";

/**
 * Picks a move for the computer side. "best" plays the engine's top move.
 * A rating plays like a person of roughly that strength: the engine scores
 * several candidate moves and one is drawn at random, weaker players being
 * more likely to pick a worse one. (A Maia-style human model is a later
 * enhancement, PLAN.md 6.4.)
 */
export async function engineMove(fen: string, strength: "best" | number): Promise<string | null> {
  const { engine } = await getActiveEngine();
  const white = fen.split(" ")[1] === "w";
  if (strength === "best") {
    const r = await engine.analyse(fen, { depth: 16, movetime: 1500, multiPv: 1 });
    return r?.lines[0]?.pv[0] ?? null;
  }
  const r = await engine.analyse(fen, { depth: strength < 1200 ? 8 : strength < 1600 ? 10 : 12, movetime: 1200, multiPv: 5 });
  const lines = r?.lines.filter((l) => l.pv.length > 0) ?? [];
  if (lines.length === 0) return null;
  return pickHumanMove(
    lines.map((l) => ({ uci: l.pv[0], score: white ? l.whiteWin : 100 - l.whiteWin })),
    strength,
    Math.random,
  );
}

/**
 * Chooses among scored candidates (win %, mover's view). Temperature grows as
 * the rating drops; anything far worse than the best is only picked by
 * low-rated play. Exported for tests.
 */
export function pickHumanMove(candidates: { uci: string; score: number }[], rating: number, random: () => number): string {
  const best = Math.max(...candidates.map((c) => c.score));
  const temperature = Math.min(16, Math.max(0.6, (2200 - rating) / 110));
  const maxLoss = rating < 900 ? 60 : rating < 1300 ? 35 : rating < 1700 ? 20 : 10;
  const pool = candidates.filter((c) => best - c.score <= maxLoss);
  const weights = pool.map((c) => Math.exp(-(best - c.score) / temperature));
  let x = random() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < pool.length; i++) {
    x -= weights[i];
    if (x <= 0) return pool[i].uci;
  }
  return pool[0].uci;
}
