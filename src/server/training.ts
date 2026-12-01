import "server-only";
import { and, asc, count, desc, eq, gte, inArray, isNull, like, lte, notExists, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { type CardNote, commonMistakes, games, lessonProgress, repertoire, reviewLog, srsCards } from "@/db/schema";
import { courseItems } from "@/data/endgames";
import { STRATEGY_LESSONS } from "@/data/strategy";
import { lossSentence, shareSentence } from "@/lib/repertoire/common";
import { themeForMotif } from "@/lib/training/lookalike";
import { OPENINGS } from "@/data/openings";
import { START_FEN, legalUcis, playUci, positionKey, replaySan, sideToMove, uciToSan } from "@/lib/chess/position";
import type { Color } from "@/lib/chess/types";
import { motifExplanation } from "@/lib/analysis/explain";
import { detectMotifs, provenGain } from "@/lib/analysis/motifs";
import { moveNumberLabel } from "@/lib/chess/analysis";
import { type Phase, phaseOf } from "@/lib/insights/profile";
import type { StoredAnalysis } from "@/lib/analysis/types";
import { NEW_PER_DAY, type Grade, gradeAnswer, isNew, newCardState, review } from "@/lib/training/srs";
import { openingAt } from "./openings/names";
import { getRepertoire, type RepMove } from "./repertoire";
import { reviewFromGame } from "./review-data";

export type Deck = "opening" | "mistake" | "punish" | "concept";

const startOfToday = () => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
};

/**
 * Finds the moves from the start position to every repertoire position you
 * can reach by following your own moves and any reply. Positions only reached
 * from a set-up position have no path.
 */
export function repertoirePaths(rep: Map<string, RepMove>, side: Color): Map<string, string[]> {
  const paths = new Map<string, string[]>();
  const queue: { fen: string; path: string[] }[] = [{ fen: START_FEN, path: [] }];
  const seen = new Set<string>();
  while (queue.length) {
    const { fen, path } = queue.shift()!;
    const key = positionKey(fen);
    if (seen.has(key) || path.length > 40) continue;
    seen.add(key);
    if (sideToMove(fen) === side) {
      const mine = rep.get(key);
      if (!mine) continue;
      paths.set(key, path);
      const next = playUci(fen, mine.uci);
      if (next) queue.push({ fen: next, path: [...path, mine.uci] });
    } else {
      // Their move: follow every reply that leads to a position you've prepared.
      for (const uci of legalUcis(fen)) {
        const next = playUci(fen, uci)!;
        if (rep.has(positionKey(next))) queue.push({ fen: next, path: [...path, uci] });
      }
    }
  }
  return paths;
}

async function insertCard(c: {
  deck: Deck;
  side: Color;
  fen: string;
  uci: string;
  path: string[] | null;
  source: string;
  note?: CardNote | null;
}) {
  const { state, due } = await newCardState();
  await db
    .insert(srsCards)
    .values({
      id: crypto.randomUUID(),
      deck: c.deck,
      side: c.side,
      positionKey: positionKey(c.fen),
      fen: c.fen,
      uci: c.uci,
      san: uciToSan(c.fen, c.uci) ?? c.uci,
      path: c.path,
      source: c.source,
      note: c.note ?? null,
      state,
      due,
      createdAt: new Date(),
    })
    .onConflictDoNothing();
}

let openingSyncStamp: string | null = null;
let mistakeSyncStamp: string | null = null;

async function currentOpeningStamp(): Promise<string> {
  const [[rep], [less], [cards]] = await Promise.all([
    db
      .select({
        n: count(),
        maxId: sql<number>`coalesce(max(${repertoire.id}), 0)`,
        ucis: sql<string>`coalesce(group_concat(${repertoire.uci}), '')`,
      })
      .from(repertoire)
      .where(eq(repertoire.set, "main")),
    db.select({ n: count(), last: sql<number>`coalesce(max(${lessonProgress.completedAt}), 0)` }).from(lessonProgress),
    db.select({ n: count() }).from(srsCards).where(eq(srsCards.deck, "opening")),
  ]);
  return `${rep.n}|${rep.maxId}|${rep.ucis}|${less.n}|${less.last}|${cards.n}`;
}

async function currentMistakeStamp(limitGames: number): Promise<string> {
  const [[done], [cards]] = await Promise.all([
    db
      .select({
        n: count(),
        last: sql<number>`coalesce(max(${games.analysedAt}), 0)`,
        played: sql<number>`coalesce(max(${games.playedAt}), 0)`,
      })
      .from(games)
      .where(eq(games.analysisStatus, "done")),
    db.select({ n: count() }).from(srsCards).where(eq(srsCards.deck, "mistake")),
  ]);
  return `${limitGames}|${done.n}|${done.last}|${done.played}|${cards.n}`;
}

/**
 * Opening cards follow your repertoire, and the lessons you've finished add
 * cards for positions your repertoire doesn't cover. When your repertoire move
 * changes, the card is reset so you learn the new move.
 */
export async function syncOpeningCards() {
  const stamp = await currentOpeningStamp();
  if (openingSyncStamp === stamp) return;
  const existing = await db.select().from(srsCards).where(eq(srsCards.deck, "opening"));
  const byKey = new Map(existing.map((c) => [`${c.side}|${c.positionKey}`, c]));
  const wanted = new Set<string>();

  for (const side of ["white", "black"] as const) {
    const rep = await getRepertoire(side);
    const paths = repertoirePaths(rep, side);
    for (const [key, m] of rep) {
      const id = `${side}|${key}`;
      wanted.add(id);
      const have = byKey.get(id);
      if (!have) {
        await insertCard({ deck: "opening", side, fen: m.fen, uci: m.uci, path: paths.get(key) ?? null, source: "repertoire" });
      } else if (uciToSan(have.fen, have.uci) !== uciToSan(m.fen, m.uci)) {
        // A different move to learn: start the card again.
        const { state, due } = await newCardState();
        await db
          .update(srsCards)
          .set({ uci: m.uci, san: m.san, source: "repertoire", state, due, introducedAt: null, path: paths.get(key) ?? have.path })
          .where(eq(srsCards.id, have.id));
      } else if (have.source !== "repertoire") {
        // The same move, first learnt in a lesson or from the coach: it now belongs to the repertoire, and what you've learnt stays.
        await db
          .update(srsCards)
          .set({ source: "repertoire", path: have.path ?? paths.get(key) ?? null })
          .where(eq(srsCards.id, have.id));
      } else if (!have.path && paths.get(key)) {
        await db.update(srsCards).set({ path: paths.get(key)! }).where(eq(srsCards.id, have.id));
      }
    }
  }

  // Finished lesson chapters: the moves you had to find yourself.
  const done = await db.select({ slug: lessonProgress.slug, chapter: lessonProgress.chapter }).from(lessonProgress);
  for (const d of done) {
    const o = OPENINGS.find((x) => x.slug === d.slug);
    const c = o?.chapters.find((x) => x.id === d.chapter);
    if (!o || !c) continue;
    const played = replaySan(START_FEN, c.line.map((s) => s.san));
    let fen = START_FEN;
    for (const [i, m] of played.entries()) {
      const id = `${c.side}|${positionKey(fen)}`;
      if (i >= c.known && sideToMove(fen) === c.side && !byKey.has(id) && !wanted.has(id)) {
        wanted.add(id);
        await insertCard({
          deck: "opening",
          side: c.side,
          fen,
          uci: m.uci,
          path: played.slice(0, i).map((p) => p.uci),
          source: `lesson:${o.slug}/${c.id}`,
        });
      } else if (byKey.has(id)) {
        const have = byKey.get(id)!;
        if (!wanted.has(id) && have.source === "repertoire" && i >= c.known && sideToMove(fen) === c.side) {
          // Its repertoire move was removed, and this lesson covers the position: the lesson's move takes over.
          // The same move keeps what you've learnt; a different one starts again.
          const same = uciToSan(have.fen, have.uci) === uciToSan(fen, m.uci);
          const fresh = same ? null : await newCardState();
          await db
            .update(srsCards)
            .set({
              source: `lesson:${o.slug}/${c.id}`,
              path: played.slice(0, i).map((p) => p.uci),
              ...(fresh ? { uci: m.uci, san: uciToSan(fen, m.uci) ?? m.uci, state: fresh.state, due: fresh.due, introducedAt: null } : {}),
            })
            .where(eq(srsCards.id, have.id));
        }
        wanted.add(id);
      }
      fen = m.fen;
    }
  }

  // Repertoire moves you removed (and that no lesson covers) stop being drilled.
  for (const c of existing) {
    if (!wanted.has(`${c.side}|${c.positionKey}`) && c.source === "repertoire") {
      await db.delete(srsCards).where(eq(srsCards.id, c.id));
    }
  }
  openingSyncStamp = await currentOpeningStamp();
}

/** Mistakes and blunders from your analysed games, as cards: find the move you missed. */
export async function syncMistakeCards(limitGames = 60) {
  const stamp = await currentMistakeStamp(limitGames);
  if (mistakeSyncStamp === stamp) return;
  const rows = await db.select().from(games).where(eq(games.analysisStatus, "done")).orderBy(desc(games.playedAt)).limit(limitGames);
  const existing = new Set(
    (await db.select({ source: srsCards.source }).from(srsCards).where(eq(srsCards.deck, "mistake"))).map((r) => r.source),
  );
  for (const g of rows) {
    if (!g.playerColor) continue;
    const r = reviewFromGame(g);
    if (!r) continue;
    for (const [i, p] of r.plies.entries()) {
      const source = `game:${g.id}:${i}`;
      if (existing.has(source)) continue;
      if (sideToMove(p.fenBefore) !== g.playerColor) continue;
      if (p.cls !== "mistake" && p.cls !== "blunder") continue;
      if (!p.bestUci || p.bestUci === p.uci) continue;
      const moment = r.moments.find((m) => m.ply === i);
      await insertCard({
        deck: "mistake",
        side: g.playerColor!,
        fen: p.fenBefore,
        uci: p.bestUci,
        path: g.startFen === START_FEN ? g.moves.slice(0, i) : null,
        source,
        note: { played: p.san, title: moment?.title ?? (p.cls === "blunder" ? "A blunder" : "A mistake"), gameTitle: r.title },
      });
    }
  }
  mistakeSyncStamp = await currentMistakeStamp(limitGames);
}

/**
 * Your opponents' mistakes (PLAN-3 phase 22): every mistake or blunder of
 * theirs in an analysed game where your reply won material (two points or
 * more, proven by the engine's line) or forced mate. The card is the position
 * after their move: punish it. Whether you found the reply in the game is kept.
 */
export async function syncPunishCards(limitGames = 60) {
  const rows = await db.select().from(games).where(eq(games.analysisStatus, "done")).orderBy(desc(games.playedAt)).limit(limitGames);
  const existing = new Set((await db.select({ source: srsCards.source }).from(srsCards).where(eq(srsCards.deck, "punish"))).map((r) => r.source));
  for (const g of rows) {
    const you = g.playerColor;
    if (!you) continue;
    const r = reviewFromGame(g);
    const positions = (g.analysis as StoredAnalysis | null)?.positions;
    if (!r || !positions) continue;
    for (const [i, p] of r.plies.entries()) {
      const source = `punish:${g.id}:${i}`;
      if (existing.has(source) || sideToMove(p.fenBefore) === you || (p.cls !== "mistake" && p.cls !== "blunder")) continue;
      const chance = punishChance(positions[i + 1], g.moves[i] ? (playUci(p.fenBefore, g.moves[i]) ?? null) : null, you);
      if (!chance) continue;
      const mine = r.plies[i + 1];
      // Found it: you played the engine's move, or one that lost next to nothing.
      const found = !!mine && (mine.uci === chance.uci || mine.loss < 5);
      await insertCard({
        deck: "punish",
        side: you,
        fen: chance.fen,
        uci: chance.uci,
        path: g.startFen === START_FEN ? g.moves.slice(0, i + 1) : null,
        source,
        note: { played: mine?.san ?? "", title: `Punish ${moveNumberLabel(i)}${p.san}`, gameTitle: r.title, their: p.san, found },
      });
    }
  }

  // Common mistakes against your repertoire join too ("common:<id>"); a rescan replaces them.
  const common = await db.select().from(commonMistakes);
  const ids = new Set(common.map((c) => `common:${c.id}`));
  for (const c of await db.select({ id: srsCards.id, source: srsCards.source }).from(srsCards).where(eq(srsCards.deck, "punish"))) {
    if (c.source.startsWith("common:") && !ids.has(c.source)) await db.delete(srsCards).where(eq(srsCards.id, c.id));
  }
  for (const c of common) {
    const source = `common:${c.id}`;
    const fen = playUci(c.fen, c.replyUci);
    if (existing.has(source) || !fen || !c.refutation[0]) continue;
    const ply = c.path ? c.path.length : null;
    await insertCard({
      deck: "punish",
      side: c.side,
      fen,
      uci: c.refutation[0],
      path: c.path ? [...c.path, c.replyUci] : null,
      source,
      note: {
        played: "",
        title: `Punish ${ply !== null ? moveNumberLabel(ply) : ""}${c.replySan}`,
        gameTitle: shareSentence(c.share, c.source, c.replySan, ply !== null ? moveNumberLabel(ply) : "").replace(/ here\.$/, ""),
        their: c.replySan,
      },
    });
  }
}

/** Your winning reply after an opponent's move, if there is one the engine's line proves: mate, or two points of material. */
export function punishChance(after: StoredAnalysis["positions"][number] | undefined, fen: string | null, you: Color) {
  if (!after || !fen || !after.pv[0]) return null;
  const sign = you === "white" ? 1 : -1;
  const mate = after.mate !== null && after.mate * sign > 0 ? after.mate * sign : null;
  const gain = provenGain(fen, after.pv, you);
  if (!mate && gain < 2) return null;
  return { fen, uci: after.pv[0], pv: after.pv.slice(0, 6), mate, gain };
}

/**
 * Concept cards (PLAN-3 phases 24 and 25): a position and a question about
 * it. The endgame course adds one per exercise you've finished: "White to
 * move: win or draw?", answered by the tablebase-checked result.
 */
export async function syncConceptCards() {
  const progress = await db.select({ chapter: lessonProgress.chapter, slug: lessonProgress.slug }).from(lessonProgress);
  const done = new Set(progress.filter((r) => r.slug === "endgames" || r.slug === "basics").map((r) => r.chapter));
  const lessonsDone = new Set(progress.filter((r) => r.slug === "strategy").map((r) => r.chapter));
  const existing = new Set((await db.select({ source: srsCards.source }).from(srsCards).where(eq(srsCards.deck, "concept"))).map((r) => r.source));
  for (const { item, section } of courseItems()) {
    const source = `concept:endgame:${item.id}`;
    if (!done.has(item.id) || existing.has(source)) continue;
    const result = item.result ?? (item.goal === "draw" ? "draw" : "win");
    const side = sideToMove(item.fen);
    const name = side === "white" ? "White" : "Black";
    const { state, due } = await newCardState();
    await db
      .insert(srsCards)
      .values({
        id: crypto.randomUUID(),
        deck: "concept",
        side,
        positionKey: positionKey(item.fen),
        fen: item.fen,
        uci: result,
        san: result === "win" ? `${name} wins` : "Draw",
        path: null,
        source,
        note: {
          played: "",
          title: `${name} to move: win or draw?`,
          gameTitle: `${section.title}: ${item.title}`,
          choices: [
            { key: "win", label: `${name} wins` },
            { key: "draw", label: "Draw" },
          ],
          explain: item.outro,
        },
        state,
        due,
        createdAt: new Date(),
      })
      .onConflictDoNothing();
  }

  // Strategy lessons (phase 25): each "choose the plan" question you've met comes back as a card.
  for (const lesson of STRATEGY_LESSONS) {
    if (!lessonsDone.has(lesson.id)) continue;
    for (const [i, step] of lesson.steps.entries()) {
      if (step.kind !== "choose") continue;
      const source = `concept:strategy:${lesson.id}:${i}`;
      if (existing.has(source)) continue;
      const right = step.options.find((o) => o.right)!;
      const { state, due } = await newCardState();
      await db
        .insert(srsCards)
        .values({
          id: crypto.randomUUID(),
          deck: "concept",
          side: sideToMove(step.fen),
          positionKey: positionKey(step.fen),
          fen: step.fen,
          uci: right.move,
          san: right.text,
          path: null,
          source,
          note: { played: "", title: step.prompt, gameTitle: lesson.title, choices: step.options.map((o) => ({ key: o.move, label: o.text })), explain: right.why },
          state,
          due,
          createdAt: new Date(),
        })
        .onConflictDoNothing();
    }
  }
}

/** Chances to punish and the ones you took, by phase of the game (the same phases as the accuracy by phase). */
export async function punishByPhase(): Promise<{ phase: Phase; chances: number; found: number }[]> {
  await syncPunishCards();
  const rows = (await db.select({ fen: srsCards.fen, source: srsCards.source, note: srsCards.note }).from(srsCards).where(eq(srsCards.deck, "punish"))).filter((r) =>
    r.source.startsWith("punish:"),
  );
  const by: Record<Phase, { chances: number; found: number }> = { opening: { chances: 0, found: 0 }, middlegame: { chances: 0, found: 0 }, endgame: { chances: 0, found: 0 } };
  for (const r of rows) {
    const ply = Number(r.source.split(":").at(-1)) + 1;
    const b = by[phaseOf(r.fen, ply)];
    b.chances++;
    if (r.note?.found) b.found++;
  }
  return (["opening", "middlegame", "endgame"] as const).map((phase) => ({ phase, ...by[phase] }));
}

/** How often you took the chance when your opponent slipped, from the punish cards. */
export async function punishStats(): Promise<{ total: number; found: number }> {
  await syncPunishCards();
  const rows = (await db.select({ note: srsCards.note, source: srsCards.source }).from(srsCards).where(eq(srsCards.deck, "punish"))).filter((r) => r.source.startsWith("punish:"));
  return { total: rows.length, found: rows.filter((r) => r.note?.found).length };
}

export interface DrillCard {
  id: string;
  deck: Deck;
  side: Color;
  fen: string;
  uci: string;
  san: string;
  /** SAN moves leading here, when known. */
  line: string[] | null;
  lastMove: string | null;
  opening: string | null;
  isNew: boolean;
  reps: number;
  note: CardNote | null;
  /** For mistakes: why, from the game's stored analysis (PLAN-3 phase 21). */
  why?: MistakeWhy | null;
}

/** What a mistake allowed and what the better move does, as engine lines (UCI), with the sentence the review prints. */
export interface MistakeWhy {
  /** The opponent's best line after the move you played, starting from the position after it. */
  punish: string[];
  /** The engine's line from the position before, starting with the better move. */
  better: string[];
  explanation: string | null;
  /** "game:<id>:<ply>" when puzzles of the same pattern can be found. */
  like?: string | null;
}

/** For punish cards: the winning line, and what it wins, from the game's stored analysis ("punish:<id>:<ply>"). */
async function punishWhy(rows: (typeof srsCards.$inferSelect)[]): Promise<Map<string, MistakeWhy>> {
  const out = new Map<string, MistakeWhy>();
  const commonIds = rows.map((r) => /^common:(\d+)$/.exec(r.source)).filter((m): m is RegExpExecArray => !!m).map((m) => Number(m[1]));
  if (commonIds.length) {
    const found = new Map((await db.select().from(commonMistakes).where(inArray(commonMistakes.id, commonIds))).map((c) => [`common:${c.id}`, c]));
    for (const r of rows) {
      const c = found.get(r.source);
      if (!c) continue;
      const first = uciToSan(r.fen, c.refutation[0]) ?? c.refutation[0];
      out.set(r.id, {
        punish: [],
        better: c.refutation,
        explanation: `${shareSentence(c.share, c.source, c.replySan, c.path ? moveNumberLabel(c.path.length) : "")} ${lossSentence(c.loss)} ${first} is the engine's answer.`,
      });
    }
  }
  const refs = rows
    .map((r) => {
      const m = /^punish:(.+):(\d+)$/.exec(r.source);
      return m ? { card: r, game: m[1], ply: Number(m[2]) } : null;
    })
    .filter((r): r is NonNullable<typeof r> => !!r);
  if (refs.length === 0) return out;
  const found = await db.select({ id: games.id, analysis: games.analysis }).from(games).where(inArray(games.id, [...new Set(refs.map((r) => r.game))]));
  const byId = new Map(found.map((g) => [g.id, g]));
  for (const { card, game, ply } of refs) {
    const after = (byId.get(game)?.analysis as StoredAnalysis | null)?.positions?.[ply + 1];
    const chance = punishChance(after, card.fen, card.side);
    if (!chance) continue;
    const first = uciToSan(card.fen, chance.uci) ?? chance.uci;
    out.set(card.id, {
      punish: [],
      better: chance.pv,
      explanation: chance.mate
        ? `${first} starts a forced checkmate in ${chance.mate}.`
        : `After ${first}, you're at least ${Math.floor(chance.gain)} ${Math.floor(chance.gain) === 1 ? "point" : "points"} of material up by the end of the engine's line.`,
    });
  }
  return out;
}

/** Looks up why for mistake cards made from games ("game:<id>:<ply>"). */
async function mistakeWhy(rows: (typeof srsCards.$inferSelect)[]): Promise<Map<string, MistakeWhy>> {
  const refs = rows
    .map((r) => {
      const m = /^game:(.+):(\d+)$/.exec(r.source);
      return m ? { card: r, game: m[1], ply: Number(m[2]) } : null;
    })
    .filter((r): r is NonNullable<typeof r> => !!r);
  const out = new Map<string, MistakeWhy>();
  if (refs.length === 0) return out;
  const found = await db
    .select({ id: games.id, analysis: games.analysis, moves: games.moves })
    .from(games)
    .where(inArray(games.id, [...new Set(refs.map((r) => r.game))]));
  const byId = new Map(found.map((g) => [g.id, g]));
  for (const { card, game, ply } of refs) {
    const g = byId.get(game);
    const positions = (g?.analysis as StoredAnalysis | null)?.positions;
    const before = positions?.[ply];
    const after = positions?.[ply + 1];
    const played = g?.moves[ply];
    const fenAfter = played ? playUci(card.fen, played) : null;
    if (!before || !after || !played || !fenAfter) continue;
    const motifs = detectMotifs({ fenBefore: card.fen, fenAfter, playedUci: played, mover: card.side, before, after, plyIndex: ply });
    out.set(card.id, {
      punish: after.pv.slice(0, 6),
      better: before.pv.slice(0, 6),
      like: motifs.some((x) => themeForMotif(x)) ? `game:${game}:${ply}` : null,
      explanation: motifs.length
        ? motifExplanation(motifs, { mover: card.side, opponent: "your opponent", winBefore: before.whiteWin, winAfter: after.whiteWin, moveLabel: "" })
        : null,
    });
  }
  return out;
}

function toDrill(c: typeof srsCards.$inferSelect): DrillCard {
  let line: string[] | null = null;
  if (c.path) {
    line = [];
    let fen = START_FEN;
    for (const u of c.path) {
      const san = uciToSan(fen, u);
      const next = playUci(fen, u);
      if (!san || !next) {
        line = null;
        break;
      }
      line.push(san);
      fen = next;
    }
  }
  return {
    id: c.id,
    // Only drill decks reach here; puzzle reviews are served by the puzzle trainer.
    deck: c.deck as Deck,
    side: c.side,
    fen: c.fen,
    uci: c.uci,
    san: c.san,
    line,
    lastMove: c.path?.at(-1) ?? null,
    opening: openingAt(c.fen)?.name ?? null,
    isNew: isNew(c.state),
    reps: Number(c.state.reps ?? 0),
    note: c.note ?? null,
  };
}

async function newIntroducedToday(deck: Deck) {
  const [r] = await db
    .select({ n: count() })
    .from(srsCards)
    .where(and(eq(srsCards.deck, deck), gte(srsCards.introducedAt, startOfToday())));
  return r.n;
}

export interface OpeningLine {
  side: Color;
  /** The whole line from the start, UCI, ending with your last move. */
  path: string[];
  sans: string[];
  /** The opening's name at the deepest named position along the line. */
  name: string | null;
  /** Your moves in this line that have cards. */
  cards: number;
}

/**
 * The lines you can drill: every opening card that no other card continues
 * from, so each line runs to the end of what you know.
 */
export async function openingLines(): Promise<OpeningLine[]> {
  await syncOpeningCards();
  const rows = await db
    .select({ side: srsCards.side, path: srsCards.path, uci: srsCards.uci })
    .from(srsCards)
    .where(and(eq(srsCards.deck, "opening"), eq(srsCards.suspended, false)));
  const withPath = rows.filter((r): r is typeof r & { path: string[] } => Array.isArray(r.path));
  const full = withPath.map((r) => ({ side: r.side as Color, line: [...r.path, r.uci] }));
  const startsWith = (a: string[], b: string[]) => b.length <= a.length && b.every((m, i) => a[i] === m);
  const leaves = full.filter((x) => !full.some((y) => y.side === x.side && y.line.length > x.line.length && startsWith(y.line, x.line)));
  const out: OpeningLine[] = leaves.map((l) => {
    const sans: string[] = [];
    let fen = START_FEN;
    let name: string | null = null;
    for (const m of l.line) {
      const san = uciToSan(fen, m);
      const next = playUci(fen, m);
      if (!san || !next) break;
      sans.push(san);
      fen = next;
      name = openingAt(fen)?.name ?? name;
    }
    const playerMoves = sans.filter((_, i) => (i % 2 === 0) === (l.side === "white")).length;
    return { side: l.side, path: l.line, sans, name, cards: playerMoves };
  });
  return out.sort((a, b) => a.side.localeCompare(b.side) || (a.name ?? "").localeCompare(b.name ?? "") || a.sans.join(" ").localeCompare(b.sans.join(" ")));
}

/**
 * Drills one line of your repertoire.
 * - For a full leaf line (as chosen on "One line", where no card continues past `path`), drills EVERY
 *   player-side move from move 1 to the end of `path`, due or not.
 * - For an intermediate branch (e.g., from RepertoireView where cards continue past `path`), drills
 *   the card at `path` and every continuation under it.
 */
export async function lineSession(side: Color, path: string[]): Promise<DrillCard[]> {
  await syncOpeningCards();
  const rows = await db
    .select()
    .from(srsCards)
    .where(and(eq(srsCards.deck, "opening"), eq(srsCards.side, side), eq(srsCards.suspended, false)));

  const startsWithPath = (p: string[] | null) => !!p && p.length >= path.length && path.every((m, i) => p[i] === m);
  const descendants = rows
    .filter((c) => startsWithPath(c.path))
    .sort((a, b) => (a.path?.length ?? 0) - (b.path?.length ?? 0));

  if (descendants.length > 0) {
    const atNode = rows.filter(
      (c) => path.length > 0 && c.path?.length === path.length - 1 && path.every((m, i) => (i < c.path!.length ? c.path![i] === m : c.uci === m)),
    );
    return [...atNode, ...descendants].slice(0, 60).map(toDrill);
  }

  const byStep = new Map<string, typeof srsCards.$inferSelect>();
  for (const r of rows) {
    if (Array.isArray(r.path)) byStep.set(`${r.path.join(",")}|${r.uci}`, r);
  }

  const out: DrillCard[] = [];
  let fen = START_FEN;
  const lineSans: string[] = [];
  for (let i = 0; i < path.length; i++) {
    const uci = path[i];
    const san = uciToSan(fen, uci);
    const next = playUci(fen, uci);
    if (!san || !next) break;
    const mover: Color = i % 2 === 0 ? "white" : "black";
    if (mover === side) {
      const prefix = path.slice(0, i);
      const key = `${prefix.join(",")}|${uci}`;
      const existing = byStep.get(key);
      if (existing) {
        out.push(toDrill(existing));
      } else {
        out.push({
          id: `line:${side}:${i}:${uci}`,
          deck: "opening",
          side,
          fen,
          uci,
          san,
          line: [...lineSans],
          lastMove: prefix.at(-1) ?? null,
          opening: openingAt(fen)?.name ?? null,
          isNew: false,
          reps: 0,
          note: null,
        });
      }
    }
    lineSans.push(san);
    fen = next;
  }

  return out.slice(0, 60);
}

/** Lightweight lookup for the first due/new card in a deck (used by Today without hydrating 80 full explanations). */
export async function firstDueCard(deck: Deck): Promise<DrillCard | null> {
  if (deck === "opening") await syncOpeningCards();
  else if (deck === "punish") await syncPunishCards();
  else if (deck === "concept") await syncConceptCards();
  else await syncMistakeCards();
  const now = new Date();
  const [due] = await db
    .select()
    .from(srsCards)
    .where(and(eq(srsCards.deck, deck), eq(srsCards.suspended, false), lte(srsCards.due, now), sql`${srsCards.introducedAt} is not null`))
    .orderBy(asc(srsCards.due))
    .limit(1);
  if (due) return toDrill(due);
  const room = Math.max(0, NEW_PER_DAY - (await newIntroducedToday(deck)));
  if (room === 0) return null;
  const fresh = await db
    .select()
    .from(srsCards)
    .where(and(eq(srsCards.deck, deck), eq(srsCards.suspended, false), isNull(srsCards.introducedAt)))
    .orderBy(asc(srsCards.createdAt))
    .limit(deck === "opening" ? 60 : 1);
  if (fresh.length === 0) return null;
  if (deck === "opening") {
    fresh.sort((a, b) => (a.path?.length ?? 99) - (b.path?.length ?? 99));
  }
  return toDrill(fresh[0]);
}

export async function drillSession(deck: Deck, options?: { gameId?: string }): Promise<DrillCard[]> {
  if (deck === "opening") await syncOpeningCards();
  else if (deck === "punish") await syncPunishCards();
  else if (deck === "concept") await syncConceptCards();
  else await syncMistakeCards();
  const now = new Date();
  // When drilling mistakes from one specific game (e.g. "3 to fix" right after a game), show that game's cards first.
  if (deck === "mistake" && options?.gameId && /^[a-z]+-[A-Za-z0-9_-]{4,40}$/.test(options.gameId)) {
    const gameRows = await db
      .select()
      .from(srsCards)
      .where(and(eq(srsCards.deck, "mistake"), eq(srsCards.suspended, false), like(srsCards.source, `game:${options.gameId}:%`)))
      .orderBy(asc(srsCards.createdAt))
      .limit(40);
    if (gameRows.length > 0) {
      // Order by ply so you work through the game chronologically.
      gameRows.sort((a, b) => Number(a.source.split(":")[2] ?? 0) - Number(b.source.split(":")[2] ?? 0));
      const why = await mistakeWhy(gameRows);
      return gameRows.map((r) => ({ ...toDrill(r), why: why.get(r.id) ?? null }));
    }
  }
  const due = await db
    .select()
    .from(srsCards)
    .where(and(eq(srsCards.deck, deck), eq(srsCards.suspended, false), lte(srsCards.due, now), sql`${srsCards.introducedAt} is not null`))
    .orderBy(asc(srsCards.due))
    .limit(80);
  const room = Math.max(0, NEW_PER_DAY - (await newIntroducedToday(deck)));
  const fresh =
    room === 0
      ? []
      : await db
          .select()
          .from(srsCards)
          .where(and(eq(srsCards.deck, deck), eq(srsCards.suspended, false), isNull(srsCards.introducedAt)))
          .orderBy(asc(srsCards.createdAt))
          .limit(500);
  // Openings: shorter lines first, so a line is learnt from its first move.
  const order = (c: typeof srsCards.$inferSelect) => c.path?.length ?? 99;
  const sorted = deck === "opening" ? [...fresh].sort((a, b) => order(a) - order(b)) : fresh;
  const rows = [...due, ...sorted.slice(0, room)];
  if (deck === "opening" || deck === "concept") return rows.map(toDrill);
  const why = deck === "punish" ? await punishWhy(rows) : await mistakeWhy(rows);
  return rows.map((r) => ({ ...toDrill(r), why: why.get(r.id) ?? null }));
}

export interface DeckCounts {
  due: number;
  newAvailable: number;
  total: number;
  reviewedToday: number;
  /** Due cards you haven't answered yet today: the backlog, without the quick re-checks of moves you missed. */
  dueUntouchedToday: number;
  /** Cards you chose to stop seeing. */
  hidden: number;
  nextDue: Date | null;
}

export async function deckCounts(deck: Deck): Promise<DeckCounts> {
  const now = new Date();
  const [due] = await db
    .select({ n: count() })
    .from(srsCards)
    .where(and(eq(srsCards.deck, deck), eq(srsCards.suspended, false), lte(srsCards.due, now), sql`${srsCards.introducedAt} is not null`));
  const [unseen] = await db
    .select({ n: count() })
    .from(srsCards)
    .where(and(eq(srsCards.deck, deck), eq(srsCards.suspended, false), isNull(srsCards.introducedAt)));
  const [total] = await db.select({ n: count() }).from(srsCards).where(eq(srsCards.deck, deck));
  const [today] = await db
    .select({ n: count() })
    .from(reviewLog)
    .innerJoin(srsCards, eq(srsCards.id, reviewLog.cardId))
    .where(and(eq(srsCards.deck, deck), gte(reviewLog.reviewedAt, startOfToday())));
  const [next] = await db
    .select({ due: srsCards.due })
    .from(srsCards)
    .where(and(eq(srsCards.deck, deck), eq(srsCards.suspended, false), sql`${srsCards.introducedAt} is not null`))
    .orderBy(asc(srsCards.due))
    .limit(1);
  const [untouched] = await db
    .select({ n: count() })
    .from(srsCards)
    .where(
      and(
        eq(srsCards.deck, deck),
        eq(srsCards.suspended, false),
        lte(srsCards.due, now),
        sql`${srsCards.introducedAt} is not null`,
        notExists(
          db
            .select({ one: sql`1` })
            .from(reviewLog)
            .where(and(eq(reviewLog.cardId, srsCards.id), gte(reviewLog.reviewedAt, startOfToday()))),
        ),
      ),
    );
  const [hidden] = await db
    .select({ n: count() })
    .from(srsCards)
    .where(and(eq(srsCards.deck, deck), eq(srsCards.suspended, true)));
  const room = Math.max(0, NEW_PER_DAY - (await newIntroducedToday(deck)));
  return {
    hidden: hidden.n,
    due: due.n,
    newAvailable: Math.min(room, unseen.n),
    total: total.n,
    reviewedToday: today.n,
    dueUntouchedToday: untouched.n,
    nextDue: next?.due ?? null,
  };
}

/** Records one answer. Returns when the card comes back. */
export async function answerCard(
  id: string,
  outcome: { correct: boolean; usedHint: boolean; shown: boolean; tookMs: number },
): Promise<{ grade: Grade; due: Date }> {
  const [card] = await db.select().from(srsCards).where(eq(srsCards.id, id));
  if (!card) throw new Error("Card not found");
  const now = new Date();
  const grade = gradeAnswer({ ...outcome, reps: Number(card.state.reps ?? 0) });
  const r = await review(card.state, grade, now);
  await db
    .update(srsCards)
    .set({ state: r.state, due: r.due, introducedAt: card.introducedAt ?? now })
    .where(eq(srsCards.id, id));
  await db.insert(reviewLog).values({ cardId: id, rating: grade, reviewedAt: now, tookMs: Math.round(outcome.tookMs), log: r.log });
  return { grade, due: r.due };
}

export async function suspendCard(id: string) {
  await db.update(srsCards).set({ suspended: true }).where(eq(srsCards.id, id));
}

/** Brings one hidden card back, with its schedule as it was. */
export async function unsuspendCard(id: string) {
  await db.update(srsCards).set({ suspended: false }).where(eq(srsCards.id, id));
}

/** Brings back every hidden card in a deck. Returns how many. */
export async function unsuspendDeck(deck: Deck): Promise<number> {
  const r = await db
    .update(srsCards)
    .set({ suspended: false })
    .where(and(eq(srsCards.deck, deck), eq(srsCards.suspended, true)));
  return r.rowsAffected;
}

/** Days in a row with at least one review or puzzle, ending today or yesterday. */
/** Local dates (YYYY-MM-DD) with any training: reviews, puzzles or lessons. */
export async function trainingDays(): Promise<Set<string>> {
  const rows = await db.all<{ d: string }>(
    sql`select distinct date(reviewed_at / 1000, 'unixepoch', 'localtime') as d from review_log
        union select distinct date(at / 1000, 'unixepoch', 'localtime') as d from puzzle_attempts
        union select distinct date(completed_at / 1000, 'unixepoch', 'localtime') as d from lesson_progress
        order by d desc limit 400`,
  );
  return new Set(rows.map((r) => r.d));
}

export const localDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export function streakFromDays(days: Set<string>): number {
  const fmt = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const day = new Date();
  if (!days.has(fmt(day))) day.setDate(day.getDate() - 1);
  let streak = 0;
  while (days.has(fmt(day))) {
    streak++;
    day.setDate(day.getDate() - 1);
  }
  return streak;
}

/** A card the user accepted from the coach: a position and the move to remember. */
export async function addCoachCard(fen: string, uci: string) {
  if (!playUci(fen, uci)) throw new Error("Illegal move");
  const side = sideToMove(fen);
  const existing = await db
    .select({ id: srsCards.id })
    .from(srsCards)
    .where(and(eq(srsCards.deck, "opening"), eq(srsCards.side, side), eq(srsCards.positionKey, positionKey(fen))));
  if (existing.length) return { added: false };
  await insertCard({ deck: "opening", side, fen, uci, path: null, source: "coach" });
  return { added: true };
}
