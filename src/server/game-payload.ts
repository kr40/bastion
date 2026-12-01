import "server-only";
import { tuesdayGame } from "@/data/sample/games";
import { clocksOf, timeControlOf } from "@/lib/games/clock";
import { ownGameExtras } from "./game-extras";
import { getGame } from "./games";
import { reviewFromGame, reviewSummaryOf, sampleStoredGame } from "./review-data";

/** Builds the client-ready StoredGame payload used by both SSR GamePage and GET /api/games?id=. */
export async function buildStoredGamePayload(id: string) {
  if (id === tuesdayGame.id) return sampleStoredGame();
  const g = await getGame(id);
  if (!g) return null;
  const review = reviewFromGame(g);
  const kinds = review?.plies.map((x) => x.kind ?? null) ?? null;
  const extras = review ? await ownGameExtras(g, review) : { leftBook: null, debrief: null };
  const a = review?.accuracy;
  const accuracy = a ? ("you" in a ? (g.playerColor === "white" ? { white: a.you, black: a.them } : { white: a.them, black: a.you }) : a) : null;
  return {
    id: g.id,
    white: g.white,
    black: g.black,
    result: g.result,
    startFen: g.startFen,
    moves: g.moves,
    openingName: g.openingName,
    playedAt: g.playedAt instanceof Date ? g.playedAt.toISOString() : g.playedAt ? String(g.playedAt) : null,
    kinds,
    whiteWin: review?.plies.map((x) => x.whiteWin) ?? null,
    whiteRating: g.whiteRating,
    blackRating: g.blackRating,
    playerColor: g.playerColor,
    source: g.source,
    timeControl: g.timeControl,
    termination: g.termination,
    clocks: clocksOf(g.pgn, g.moves.length),
    increment: timeControlOf(g.pgn)?.inc ?? 0,
    facts: review?.facts ?? null,
    analysisStatus: g.analysisStatus,
    sourceUrl: g.sourceUrl,
    leftBook: extras.leftBook,
    debrief: extras.debrief,
    review: review && accuracy ? reviewSummaryOf(review, accuracy) : null,
  };
}
