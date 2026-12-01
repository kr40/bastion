"use client";

import { useSearchParams } from "next/navigation";
import { AnalysisBoard } from "./AnalysisBoard";

/**
 * The analysis board for the position or the game its address asks for. The page is kept alive when
 * you go elsewhere, and the board reads what to show once when it starts, so a second link (another
 * opening from a player's page, say) used to leave the first position on the board. Keyed by what
 * the address names, the board starts again whenever that changes, and only then: saving changes
 * other parts of the address and keeps the board as it is.
 *
 * A database or masters game (?ref=, ?game=) and a finished broadcast game (?b=) open here like
 * every other game (PLAN-8, step 7): the board with the game on it, its Review and Summary tabs.
 */
export function AnalysisRoute() {
  const params = useSearchParams();
  const key = ["start", "fen", "moves", "ref", "game", "g", "b"].map((k) => params.get(k) ?? "").join("|");
  return <AnalysisBoard key={key} />;
}
