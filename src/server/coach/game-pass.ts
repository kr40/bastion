import "server-only";
import { sideToMove } from "@/lib/chess/position";
import { type PassEstimate, estimatePass } from "@/lib/coach/cost";
import { getGame } from "../games";
import { reviewFromGame } from "../review-data";
import { explainMove, hasExplanation } from "./explain";
import { currentSetup } from "./providers";

/**
 * "Write explanations for this game's mistakes" (PLAN-3 phase 21): the coach
 * explains each of your mistakes and blunders in one game. Never automatic:
 * the plan (how many, roughly what it costs) is shown first, and every move
 * the coach names is checked before an explanation is kept (explainMove).
 */

export interface PassPlan {
  /** Your mistakes and blunders in the game. */
  mistakes: number;
  /** Of those, how many the coach has already explained. */
  done: number;
  model: string | null;
  estimate: PassEstimate | null;
}

async function yourMistakes(gameId: string) {
  const g = await getGame(gameId);
  const r = g ? reviewFromGame(g) : null;
  if (!r?.you) return [];
  return r.plies.filter((p) => sideToMove(p.fenBefore) === r.you && (p.cls === "mistake" || p.cls === "blunder"));
}

export async function passPlan(gameId: string): Promise<PassPlan> {
  const setup = await currentSetup();
  const list = await yourMistakes(gameId);
  let done = 0;
  for (const p of list) if (await hasExplanation(p.fenBefore, p.uci)) done++;
  return { mistakes: list.length, done, model: setup?.model ?? null, estimate: setup ? estimatePass(setup.model, list.length - done) : null };
}

/** Explains every mistake not explained yet. Explanations that can't be checked are dropped, and the written ones stay. */
export async function runPass(gameId: string): Promise<{ written: number; skipped: number }> {
  if (!(await currentSetup())) throw new Error("Add a coach key in Settings first.");
  let written = 0;
  let skipped = 0;
  for (const p of await yourMistakes(gameId)) {
    if (await hasExplanation(p.fenBefore, p.uci)) continue;
    if (await explainMove(p.fenBefore, p.uci)) written++;
    else skipped++;
  }
  return { written, skipped };
}
