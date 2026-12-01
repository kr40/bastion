import "server-only";
import { sideToMove } from "@/lib/chess/position";
import type { GameRow } from "./games";
import { type LeftBook, findLeftBook, getRepertoire } from "./repertoire";
import { outcomeWord, type reviewFromGame } from "./review-data";

type Review = NonNullable<ReturnType<typeof reviewFromGame>>;

/**
 * What a game of the owner's has that nobody else's has, worked out from its review: where it left
 * his repertoire, and the debrief owed on a loss. One place for it, used by the game's own page and
 * by the analysis board (PLAN-8, step 6), so the two cannot disagree.
 */
export async function ownGameExtras(game: GameRow, review: Review): Promise<{ leftBook: LeftBook | null; debrief: { ply: number } | null }> {
  if (!review.you) return { leftBook: null, debrief: null };
  const leftBook = findLeftBook(game.startFen, game.moves, review.you, await getRepertoire(review.you));
  // A loss you haven't debriefed: ask once about its worst mistake (PLAN-3 phase 30).
  let debrief: { ply: number } | null = null;
  if (!game.debrief && outcomeWord(game.result, review.you) === "lost") {
    const first = sideToMove(game.startFen) === review.you ? 0 : 1;
    let worst = -1;
    for (let i = first; i < review.plies.length; i += 2) if (review.plies[i].cls && (worst < 0 || review.plies[i].loss > review.plies[worst].loss)) worst = i;
    if (worst >= 0) debrief = { ply: worst };
  }
  return { leftBook, debrief };
}
