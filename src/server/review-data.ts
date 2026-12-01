import "server-only";
import { resultOverlay, vsTitle } from "@/lib/games/result";
import { tuesdayGame } from "@/data/sample/games";
import type { ReviewData } from "@/lib/analysis/review-data";
import { buildReview } from "@/lib/analysis/review";
import type { StoredAnalysis } from "@/lib/analysis/types";
import { gameAccuracy } from "@/lib/chess/analysis";
import { START_FEN, gamePositions, sideToMove } from "@/lib/chess/position";
import { clockSummary, clocksOf, timeControlOf } from "@/lib/games/clock";
import { formatDayLabel, outcomeOf } from "@/lib/games/outcome";
import { themeForMotif } from "@/lib/training/lookalike";
import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import { games } from "@/db/schema";
import { type GameRow, getGame } from "./games";
import { openingOfLine } from "./openings/names";
import { gameFacts } from "@/lib/games/facts";

const SITE = { lichess: "Lichess", chesscom: "Chess.com", pgn: "an imported PGN", practice: "Bastion, a practice game" } as const;

const dayLabel = (d: Date | null) => formatDayLabel(d, { longMonth: true });

export function outcomeWord(result: string, you: "white" | "black" | null): "won" | "lost" | "drew" | null {
  const o = outcomeOf(result, you);
  return o === "win" ? "won" : o === "loss" ? "lost" : o === "draw" ? "drew" : null;
}

export function gameTitle(g: Pick<GameRow, "white" | "black" | "result" | "playerColor">): string {
  const you = g.playerColor;
  if (!you) return `${g.white} vs ${g.black}`;
  const opp = you === "white" ? g.black : g.white;
  const o = outcomeWord(g.result, you);
  return o === "won" ? `Beat ${opp}` : o === "lost" ? `Lost to ${opp}` : o === "drew" ? `Drew with ${opp}` : `Against ${opp}`;
}

/** Builds review data from a stored, analysed game. */
export function reviewFromGame(g: GameRow): ReviewData | null {
  const analysis = g.analysis as StoredAnalysis | null;
  if (g.analysisStatus !== "done" || !analysis) return null;
  const review = buildReview({
    startFen: g.startFen,
    moves: g.moves,
    positions: analysis.positions,
    playerColor: g.playerColor,
    bookPlies: g.bookPlies,
    theoryPlies: openingOfLine(g.startFen, g.moves)?.plies ?? 0,
    white: g.white,
    black: g.black,
    result: g.result,
    termination: g.termination,
  });
  const you = g.playerColor;
  const yourRating = you === "white" ? g.whiteRating : you === "black" ? g.blackRating : null;
  const theirRating = you === "white" ? g.blackRating : you === "black" ? g.whiteRating : null;
  const day = dayLabel(g.playedAt);
  const where = `${SITE[g.source]}${g.timeControl ? `, ${g.timeControl}` : ""}`;
  // A game kept for its review (PLAN-6, item 21) says where it is from: its event, and the broadcast or your databases.
  const kept = g.sourceId?.startsWith("broadcast:") ? "the Lichess broadcast" : g.sourceId?.startsWith("ref:master-") ? "the Lichess masters database" : g.sourceId?.startsWith("ref:") ? "your reference databases" : null;
  const event = kept ? (g.pgn.match(/\[BroadcastName "([^"?]+)"\]/)?.[1] ?? g.pgn.match(/\[Event "([^"?]+)"\]/)?.[1] ?? null) : null;
  const year = kept ? (g.pgn.match(/\[Date "(\d{4})/)?.[1] ?? null) : null;
  const parts = kept ? [`${[event, year && !event?.includes(year) ? year : null].filter(Boolean).join(", ") || "A game"}, from ${kept}.`] : [day ? `${day} on ${where}.` : `From ${where}.`];
  if (you) {
    const o = outcomeWord(g.result, you);
    if (o) parts.unshift(`You ${o}.`);
    parts.push(
      `You played ${you === "white" ? "White" : "Black"}${yourRating ? ` (${yourRating})` : ""}${theirRating ? ` against ${theirRating}` : ""}.`,
    );
  }
  if (!you) {
    const r = resultOverlay(g.result, { white: g.white, black: g.black });
    if (r) parts.unshift(`${r.words}, ${r.score}.`);
  }
  if (g.termination) parts.push(`${g.termination}.`);

  return {
    id: g.id,
    title: vsTitle(g.white, g.black),
    subtitle: parts.join(" ").trim(),
    facts: gameFacts({ white: g.white, black: g.black, whiteRating: g.whiteRating, blackRating: g.blackRating, result: g.result, termination: g.termination, you, day: kept ? null : day, site: kept ? null : SITE[g.source], timeControl: g.timeControl, event: kept ? [event, year && !event?.includes(year) ? year : null].filter(Boolean).join(", ") || "A game kept for its review" : null }),
    result: g.result,
    how: g.termination,
    clocks: clocksOf(g.pgn, g.moves.length),
    increment: timeControlOf(g.pgn)?.inc ?? 0,
    orientation: you ?? "white",
    you,
    opponentName: you === "white" ? g.black : you === "black" ? g.white : "",
    site: g.source === "chesscom" || g.source === "lichess" ? g.source : undefined,
    players: { white: { name: g.white, rating: g.whiteRating }, black: { name: g.black, rating: g.blackRating } },
    opening: g.openingName ? { name: g.openingName, eco: g.eco } : null,
    story: review.story,
    wentWell: review.wentWell,
    accuracy: you
      ? { you: review.accuracy[you], them: review.accuracy[you === "white" ? "black" : "white"] }
      : review.accuracy,
    piecesLost: review.piecesLost,
    plies: review.plies,
    start: analysis.positions[0] && { whiteWin: analysis.positions[0].whiteWin, cp: analysis.positions[0].cp, mate: analysis.positions[0].mate },
    finalFen: gamePositions(g.startFen, g.moves).at(-1)!,
    startFen: g.startFen,
    moments: review.moments.map((m) => ({
      ...m,
      arrows: m.arrows,
      // Your own mistakes with a pattern the puzzle collection trains.
      like: you && review.plies[m.ply]?.mover === you && m.motifs.some((x) => themeForMotif(x)) ? `game:${g.id}:${m.ply}` : null,
    })),
    sourceUrl: g.sourceUrl,
    engine: analysis.engine,
  };
}

/** The design-phase sample game, in the same shape. */
export function sampleReview(): ReviewData {
  const g = tuesdayGame;
  return {
    id: g.id,
    title: vsTitle(g.opponent.name, "You"),
    subtitle: `You lost. ${g.dayLabel} on ${g.site}, ${g.timeControl}. You played Black (${g.you.rating}) against ${g.opponent.rating}. ${g.ending}.`,
    orientation: "black",
    you: "black",
    opponentName: g.opponent.name,
    opening: { name: g.opening.name, eco: g.opening.eco },
    story:
      "You walked into the [[friedLiver]] on move 6, then fought back and were level again by move 13. One rook move let White's queen in, and the game ended three moves later.",
    wentWell: g.wentWell,
    accuracy: { you: gameAccuracy(g.plies, "black"), them: gameAccuracy(g.plies, "white") },
    plies: g.plies,
    finalFen: g.finalFen,
    startFen: START_FEN,
    moments: g.moments.map((m) => {
      const p = g.plies[m.ply];
      return {
        ...m,
        arrows: [
          { from: p.uci.slice(0, 2), to: p.uci.slice(2, 4), tone: "bad" as const },
          { from: p.bestUci.slice(0, 2), to: p.bestUci.slice(2, 4), tone: "good" as const },
          ...(m.arrows ?? []),
        ],
      };
    }),
    sourceUrl: null,
    engine: "Stockfish 19 lite",
  };
}

/** Accuracy of both sides in an analysed game. Building a review means replaying the game, so each is worked out once per analysis. */
/** Accuracy of each side, with the pieces each side lost for nothing beside it (PLAN-3 phase 21). */
export interface GameScore {
  white: number;
  black: number;
  piecesLost: { white: number; black: number };
}
const store = globalThis as unknown as { __outpostScores?: Map<string, GameScore | null> };
const accuracyCache = (store.__outpostScores ??= new Map());

export async function accuracyOf(g: { id: string; analysisStatus: string; analysedAt: Date | null; summary?: GameScore | null }): Promise<GameScore | null> {
  if (g.analysisStatus !== "done") return null;
  // Stored with the game since PLAN-4 phase 32; older analyses are filled in the first time they're asked for.
  if (g.summary) return g.summary;
  const key = `${g.id}|${g.analysedAt?.getTime() ?? 0}`;
  if (!accuracyCache.has(key)) {
    const full = await getGame(g.id);
    const r = full ? reviewFromGame(full) : null;
    const a = r?.accuracy;
    accuracyCache.set(
      key,
      a && r
        ? { ...("you" in a ? (full!.playerColor === "white" ? { white: a.you, black: a.them } : { white: a.them, black: a.you }) : a), piecesLost: r.piecesLost }
        : null,
    );
  }
  const score = accuracyCache.get(key) ?? null;
  if (score) await db.update(games).set({ summary: score }).where(eq(games.id, g.id)).catch(() => {});
  return score;
}

/** The score summary of an analysed game, worked out once and stored (called when analysis finishes). */
export async function storeSummary(id: string): Promise<void> {
  const full = await getGame(id);
  if (!full || full.analysisStatus !== "done") return;
  await accuracyOf({ id, analysisStatus: "done", analysedAt: full.analysedAt, summary: null });
  if (full.playerColor) {
    const r = reviewFromGame(full);
    const clock = clockSummary(full.pgn, full.moves.length, sideToMove(full.startFen) === full.playerColor, r ? (ply) => r.plies[ply]?.cls === "mistake" || r.plies[ply]?.cls === "blunder" : null);
    if (clock) await db.update(games).set({ clock }).where(eq(games.id, id)).catch(() => {});
  }
}

/**
 * The game as a whole, as the analysis board's Summary tab asks for it: the story, what went well, each
 * side's accuracy, the key moments, and the engine's best move and line at every move.
 */
export function reviewSummaryOf(review: ReviewData, accuracy: { white: number; black: number }) {
  return {
    story: review.story,
    wentWell: review.wentWell,
    accuracy,
    piecesLost: review.piecesLost ?? null,
    moments: review.moments.map((m) => ({ ply: m.ply, kind: m.kind, title: m.title, says: m.explanation, like: m.like ?? null })),
    engine: review.engine ?? null,
    best: review.plies.map((x) => x.bestUci ?? null),
    lines: review.plies.map((x) => x.bestPv ?? (x.bestUci ? [x.bestUci] : [])),
  };
}

/**
 * The sample game of a first visit, in the shape /api/games?id= answers with for a stored game. It is not
 * in the database, and until PLAN-8's last step it had a screen of its own (the old review); now it opens
 * on the analysis board like every other game.
 */
export function sampleStoredGame() {
  const g = tuesdayGame;
  const review = sampleReview();
  const a = review.accuracy;
  const accuracy = "you" in a ? { white: a.them, black: a.you } : a;
  return {
    id: g.id,
    white: g.opponent.name,
    black: "You",
    result: g.result === "win" ? "0-1" : g.result === "loss" ? "1-0" : "1/2-1/2",
    startFen: START_FEN,
    moves: g.plies.map((x) => x.uci),
    openingName: g.opening.name,
    playedAt: null,
    kinds: review.plies.map((x) => x.kind ?? null),
    whiteWin: review.plies.map((x) => x.whiteWin),
    whiteRating: g.opponent.rating,
    blackRating: g.you.rating,
    playerColor: g.you.color,
    source: g.site === "Lichess" ? "lichess" : "chesscom",
    timeControl: g.timeControl,
    termination: null,
    clocks: [],
    increment: 0,
    facts: review.facts ?? null,
    analysisStatus: "done",
    sourceUrl: null,
    leftBook: null,
    debrief: null,
    review: reviewSummaryOf(review, accuracy),
  };
}
