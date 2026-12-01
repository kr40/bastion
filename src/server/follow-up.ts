import "server-only";
import { and, asc, count, desc, eq, gt, inArray, isNotNull, isNull, like, ne, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { type GameFollowUp, games, srsCards } from "@/db/schema";
import { GLOSSARY } from "@/data/glossary";
import { positionKey } from "@/lib/chess/position";
import type { Color } from "@/lib/chess/types";
import { outcomeOf } from "@/lib/games/outcome";
import { type RepMove, findLeftBook, getRepertoire } from "./repertoire";
import { gameTitle, reviewFromGame } from "./review-data";
import { syncMistakeCards } from "./training";

/**
 * PLAN-3 phase 20: each analysed game feeds your training without you asking.
 * Its mistakes become cards (syncMistakeCards), and where it left your
 * repertoire is checked: if you were the one who went wrong, that opening move
 * comes back in today's review; if your opponent played something you hadn't
 * prepared, the inbox on Today offers to prepare an answer.
 */

/** Follows up one analysed game. Safe to call twice: it only runs once per game. */
/** Games that make cards: your latest this many. Older ones count in statistics only. */
export const RECENT_GAMES = 100;

export async function followUpGame(id: string, opts: { cardsSynced?: boolean } = {}): Promise<GameFollowUp | null> {
  const g = await db.query.games.findFirst({ where: eq(games.id, id) });
  if (!g || g.analysisStatus !== "done" || g.followedUpAt) return (g?.followUp as GameFollowUp | null) ?? null;

  let leftBook: GameFollowUp["leftBook"] = null;
  let openingCardDue = false;
  // Old games inform statistics; only recent ones train (PLAN-4 phase 32). A game outside your latest 100 makes no cards.
  if (g.playerColor && g.playedAt) {
    const newer = await db.$count(games, and(isNotNull(games.playerColor), gt(games.playedAt, g.playedAt)));
    if (newer >= RECENT_GAMES) {
      const followUp: GameFollowUp = { leftBook: null, mistakeCards: 0, openingCardDue: false };
      await db.update(games).set({ followUp, followedUpAt: new Date() }).where(eq(games.id, id));
      return followUp;
    }
  }
  if (g.playerColor) {
    if (!opts.cardsSynced) await syncMistakeCards(60);
    leftBook = findLeftBook(g.startFen, g.moves, g.playerColor, await knownMoves(g.playerColor));
    if (leftBook?.who === "you") {
      // The move you were meant to play: due now, so today's review asks it again.
      const r = await db
        .update(srsCards)
        .set({ due: new Date() })
        .where(
          and(
            eq(srsCards.deck, "opening"),
            eq(srsCards.side, g.playerColor),
            eq(srsCards.positionKey, positionKey(leftBook.fen)),
            eq(srsCards.suspended, false),
          ),
        );
      openingCardDue = r.rowsAffected > 0;
    }
  }
  const [{ n }] = await db
    .select({ n: count() })
    .from(srsCards)
    .where(and(eq(srsCards.deck, "mistake"), like(srsCards.source, `game:${g.id}:%`)));
  const followUp: GameFollowUp = { leftBook, mistakeCards: n, openingCardDue };
  await db.update(games).set({ followUp, followedUpAt: new Date() }).where(eq(games.id, id));
  return followUp;
}

/** Your repertoire for a side, plus the opening moves you've learnt in lessons (your review cards) where it has none. */
async function knownMoves(side: Color): Promise<Map<string, RepMove>> {
  const rep = await getRepertoire(side);
  const cards = await db
    .select({ key: srsCards.positionKey, fen: srsCards.fen, uci: srsCards.uci, san: srsCards.san, source: srsCards.source })
    .from(srsCards)
    .where(and(eq(srsCards.deck, "opening"), eq(srsCards.side, side), eq(srsCards.suspended, false)));
  const out = new Map(rep);
  for (const c of cards) if (!out.has(c.key)) out.set(c.key, { fen: c.fen, uci: c.uci, san: c.san, source: c.source });
  return out;
}

/** Catches up on analysed games not followed up yet (say, analysed before a restart). */
export async function followUpPending(limit = 20): Promise<number> {
  const rows = await db
    .select({ id: games.id })
    .from(games)
    .where(and(eq(games.analysisStatus, "done"), isNull(games.followedUpAt)))
    .orderBy(asc(games.analysedAt))
    .limit(limit);
  if (rows.length) await syncMistakeCards(60);
  for (const r of rows) await followUpGame(r.id, { cardsSynced: true });
  return rows.length;
}

/** The story with glossary markers turned into plain words. */
export function plainStory(story: string): string {
  return story.replace(/\[\[(\w+)\]\]/g, (_, key: string) => (GLOSSARY as Record<string, { term: string }>)[key]?.term.toLowerCase() ?? key);
}

export interface InboxGame {
  id: string;
  title: string;
  /** One line about the game: its story once analysed. */
  line: string;
  opening: string | null;
  playedAt: number | null;
  analysed: boolean;
  /** True only while the background engine queue is still analyzing this game (not error/skipped). */
  pending: boolean;
  /** The same facts as a row of Recent games: how it went for you, against whom, with which colour, at what time control, how accurately. */
  outcome: "win" | "loss" | "draw" | null;
  opponent: string;
  rating: number | null;
  colour: "white" | "black" | null;
  time: string;
  accuracy: number | null;
  /** What the game gave your training. */
  fed: { mistakeCards: number; openingCardDue: boolean; prepare: { fen: string; played: string; side: "white" | "black" } | null };
}

export interface Inbox {
  games: InboxGame[];
  /** Unseen games in all, beyond the few listed. */
  total: number;
}

/** Your games you haven't opened yet, newest first. Practice games are left out: you saw them as you played. */
export async function gameInbox(limit = 5): Promise<Inbox> {
  const where = and(isNull(games.viewedAt), ne(games.source, "practice"), isNotNull(games.playerColor));
  const [[{ total }], rows] = await Promise.all([
    db.select({ total: count() }).from(games).where(where),
    db.select().from(games).where(where).orderBy(desc(games.playedAt), desc(games.importedAt)).limit(limit),
  ]);
  return {
    total,
    games: rows.map((g) => {
      const review = reviewFromGame(g);
      // The title already says who won; the line adds how: length, colour, ending, then the story's turning point.
      const moves = Math.ceil(g.moves.length / 2);
      const how = `${moves} ${moves === 1 ? "move" : "moves"} with ${g.playerColor === "white" ? "White" : "Black"}${g.termination ? `, ${g.termination.toLowerCase()}` : ""}.`;
      const sentence = review ? [how, ...plainStory(review.story).split(/(?<=\.)\s/).slice(1)].join(" ") : null;
      const f = g.followUp as GameFollowUp | null;
      return {
        id: g.id,
        title: gameTitle(g),
        line: sentence ?? (g.analysisStatus === "error" ? "Couldn't be analyzed." : "Being analyzed."),
        opening: g.openingName,
        playedAt: g.playedAt ? g.playedAt.getTime() : null,
        analysed: !!review,
        pending: g.analysisStatus === "pending" || g.analysisStatus === "running",
        outcome: outcomeOf(g.result, g.playerColor),
        opponent: g.playerColor === "white" ? g.black : g.white,
        rating: (g.playerColor === "white" ? g.blackRating : g.whiteRating) ?? null,
        colour: g.playerColor,
        time: g.timeControl ?? "",
        accuracy: review && "you" in review.accuracy ? review.accuracy.you : null,
        fed: {
          mistakeCards: f?.mistakeCards ?? 0,
          openingCardDue: f?.openingCardDue ?? false,
          prepare: f?.leftBook?.who === "them" && g.playerColor ? { fen: f.leftBook.fen, played: f.leftBook.played, side: g.playerColor } : null,
        },
      };
    }),
  };
}

/** Marks games as seen. With no ids, every game in the inbox. */
export async function markViewed(ids?: string[]): Promise<number> {
  const r = await db
    .update(games)
    .set({ viewedAt: new Date() })
    .where(ids ? and(inArray(games.id, ids), isNull(games.viewedAt)) : isNull(games.viewedAt));
  return r.rowsAffected;
}

/** What your most recent followed-up games added, for the line on Today. */
export async function recentlyFed(): Promise<{ games: number; mistakeCards: number; openingCards: number }> {
  const since = new Date(Date.now() - 2 * 86_400_000);
  const rows = await db
    .select({ f: games.followUp })
    .from(games)
    .where(and(isNotNull(games.followedUpAt), sql`${games.followedUpAt} >= ${since.getTime()}`, isNotNull(games.followUp)));
  let mistakeCards = 0;
  let openingCards = 0;
  for (const r of rows) {
    const f = r.f as GameFollowUp;
    mistakeCards += f.mistakeCards;
    if (f.openingCardDue) openingCards++;
  }
  return { games: rows.length, mistakeCards, openingCards };
}
