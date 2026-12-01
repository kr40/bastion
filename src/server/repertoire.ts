import "server-only";
import { and, count, desc, eq, gte, like } from "drizzle-orm";
import { db } from "@/db/client";
import { games, repertoire, reviewLog, srsCards } from "@/db/schema";
import { legalUcis } from "@/lib/chess/position";
import { treeFromPgn } from "@/lib/chess/tree";
import { OPENINGS, openingBySlug } from "@/data/openings";
import { START_FEN, playUci, positionKey, replaySan, sideToMove, uciToSan } from "@/lib/chess/position";
import type { Color } from "@/lib/chess/types";
import { explore, type ExplorerMove } from "./openings/explorer";

export interface RepMove {
  fen: string;
  uci: string;
  san: string;
  source: string;
  note?: string | null;
}

/** Your repertoire for one side: "main" unless another (experimental) set is named. */
export async function getRepertoire(side: Color, set = "main"): Promise<Map<string, RepMove>> {
  const rows = await db.select().from(repertoire).where(and(eq(repertoire.side, side), eq(repertoire.set, set)));
  return new Map(rows.map((r) => [r.positionKey, { fen: r.fen, uci: r.uci, san: r.san, source: r.source, note: r.note }]));
}

/** The repertoires you have for a side: "main" first, then experimental ones. */
export async function listSets(side: Color): Promise<{ set: string; moves: number }[]> {
  const rows = await db.select({ set: repertoire.set, n: count() }).from(repertoire).where(eq(repertoire.side, side)).groupBy(repertoire.set);
  const out = rows.map((r) => ({ set: r.set, moves: r.n }));
  if (!out.some((r) => r.set === "main")) out.push({ set: "main", moves: 0 });
  return out.sort((a, b) => (a.set === "main" ? -1 : b.set === "main" ? 1 : a.set.localeCompare(b.set)));
}

/** Sets your move in a position (replacing any previous choice). */
export async function setRepMove(side: Color, fen: string, uci: string, source: string, set = "main") {
  if (sideToMove(fen) !== side) throw new Error("It isn't your move in that position.");
  const san = uciToSan(fen, uci);
  if (!san) throw new Error("That move isn't legal.");
  const row = { side, set, positionKey: positionKey(fen), fen, uci, san, source, createdAt: new Date() };
  await db
    .insert(repertoire)
    .values(row)
    .onConflictDoUpdate({ target: [repertoire.side, repertoire.set, repertoire.positionKey], set: { fen, uci, san, source, createdAt: row.createdAt } });
}

export async function removeRepMove(side: Color, fen: string, set = "main") {
  await db.delete(repertoire).where(and(eq(repertoire.side, side), eq(repertoire.set, set), eq(repertoire.positionKey, positionKey(fen))));
}

export async function setRepNote(side: Color, fen: string, note: string, set = "main") {
  await db
    .update(repertoire)
    .set({ note: note.trim() ? note.trim().slice(0, 2000) : null })
    .where(and(eq(repertoire.side, side), eq(repertoire.set, set), eq(repertoire.positionKey, positionKey(fen))));
}

export async function deleteSet(side: Color, set: string) {
  if (set === "main") throw new Error("The main repertoire can't be deleted.");
  await db.delete(repertoire).where(and(eq(repertoire.side, side), eq(repertoire.set, set)));
}

/** Copies an experimental set into your main repertoire; where main already has a different move, yours is kept. */
export async function copySetToMain(side: Color, set: string): Promise<{ added: number; kept: number }> {
  if (set === "main") return { added: 0, kept: 0 };
  const [from, main] = await Promise.all([getRepertoire(side, set), getRepertoire(side)]);
  let added = 0;
  let kept = 0;
  for (const [key, m] of from) {
    const have = main.get(key);
    if (have) {
      if (have.uci !== m.uci) kept++;
      continue;
    }
    await setRepMove(side, m.fen, m.uci, m.source, "main");
    if (m.note) await setRepNote(side, m.fen, m.note);
    added++;
  }
  return { added, kept };
}

/**
 * Your side's moves from a PGN, every variation included, into a repertoire.
 * A position where you already have a different move keeps yours unless `overwrite`.
 */
export async function importPgn(side: Color, pgn: string, set = "main", overwrite = false): Promise<{ added: number; kept: number; games: number }> {
  const existing = await getRepertoire(side, set);
  let added = 0;
  let kept = 0;
  const games = pgn.split(/\n\s*\n(?=\[)/).filter((g) => g.trim());
  for (const text of games) {
    const tree = treeFromPgn(text);
    if ("error" in tree) continue;
    for (const n of Object.values(tree.nodes)) {
      if (n.parent === null) continue;
      const parent = tree.nodes[n.parent];
      if (sideToMove(parent.fen) !== side) continue;
      const key = positionKey(parent.fen);
      const have = existing.get(key);
      if (have && (have.uci === n.uci || !overwrite)) {
        if (have.uci !== n.uci) kept++;
        continue;
      }
      await setRepMove(side, parent.fen, n.uci, "pgn", set);
      existing.set(key, { fen: parent.fen, uci: n.uci, san: n.san, source: "pgn" });
      added++;
    }
  }
  return { added, kept, games: games.length };
}

export interface Suggestion {
  fen: string;
  line: string[];
  uci: string;
  san: string;
  games: number;
  share: number;
  score: number;
}

/**
 * Moves you play consistently in your own games (in a position you reached at
 * least `minGames` times in the first moves, the same move at least 60% of the
 * time) that aren't in your repertoire yet: a quick way to write down what you
 * already play.
 */
export async function suggestFromGames(side: Color, { minGames = 3, maxPly = 16 } = {}): Promise<Suggestion[]> {
  const rep = await getRepertoire(side);
  const rows = await db.select({ startFen: games.startFen, moves: games.moves, playerColor: games.playerColor, result: games.result }).from(games).where(eq(games.playerColor, side));
  const at = new Map<string, { fen: string; line: string[]; moves: Map<string, { n: number; pts: number }>; n: number }>();
  for (const g of rows) {
    if (g.startFen !== START_FEN) continue;
    const pts = g.result === "1/2-1/2" ? 0.5 : (g.result === "1-0") === (side === "white") ? 1 : 0;
    let fen = START_FEN;
    const line: string[] = [];
    for (let i = 0; i < Math.min(maxPly, g.moves.length); i++) {
      const uci = g.moves[i];
      const san = uciToSan(fen, uci);
      const next = playUci(fen, uci);
      if (!san || !next) break;
      if (sideToMove(fen) === side) {
        const key = positionKey(fen);
        const e = at.get(key) ?? { fen, line: [...line], moves: new Map(), n: 0 };
        e.n++;
        const m = e.moves.get(uci) ?? { n: 0, pts: 0 };
        m.n++;
        m.pts += pts;
        e.moves.set(uci, m);
        at.set(key, e);
      }
      line.push(san);
      fen = next;
    }
  }
  const out: Suggestion[] = [];
  for (const [key, e] of at) {
    if (rep.has(key) || e.n < minGames) continue;
    const [uci, m] = [...e.moves.entries()].sort((a, b) => b[1].n - a[1].n)[0];
    if (m.n / e.n < 0.6) continue;
    out.push({ fen: e.fen, line: e.line, uci, san: uciToSan(e.fen, uci)!, games: m.n, share: m.n / e.n, score: Math.round((m.pts / m.n) * 100) });
  }
  return out.sort((a, b) => a.line.length - b.line.length || b.games - a.games).slice(0, 60);
}

export interface RepRow {
  fen: string;
  key: string;
  /** Moves from the start to this position (SAN). */
  line: string[];
  /** The same as UCI, to drill this line. */
  path: string[];
  depth: number;
  san: string;
  uci: string;
  note: string | null;
  source: string;
  status: "new" | "learning" | "solid" | "shaky" | "untrained";
  due: number | null;
}

/**
 * Your repertoire as a tree from the start position: your move in each
 * position, then every opponent reply that leads to another position you've
 * prepared. Positions reached by transposition appear once, where first met.
 */
export async function repertoireTree(side: Color, set = "main"): Promise<RepRow[]> {
  const rep = await getRepertoire(side, set);
  const cards = set === "main" ? await db.select().from(srsCards).where(and(eq(srsCards.deck, "opening"), eq(srsCards.side, side))) : [];
  const card = new Map(cards.map((c) => [c.positionKey, c]));
  const seen = new Set<string>();
  const out: RepRow[] = [];
  const status = (key: string): RepRow["status"] => {
    const c = card.get(key);
    if (!c) return "untrained";
    if (!c.introducedAt) return "new";
    const st = c.state as { stability?: number; lapses?: number; state?: number };
    if ((st.lapses ?? 0) >= 2 || st.state === 3) return "shaky";
    if ((st.stability ?? 0) >= 14) return "solid";
    return "learning";
  };
  const walk = (fen: string, line: string[], path: string[], depth: number) => {
    if (out.length > 2000) return;
    if (sideToMove(fen) === side) {
      const key = positionKey(fen);
      const mine = rep.get(key);
      if (!mine || seen.has(key)) return;
      seen.add(key);
      out.push({ fen, key, line, path, depth, san: mine.san, uci: mine.uci, note: mine.note ?? null, source: mine.source, status: status(key), due: card.get(key)?.due?.getTime() ?? null });
      const next = playUci(fen, mine.uci);
      if (next) walk(next, [...line, mine.san], [...path, mine.uci], depth + 1);
      return;
    }
    // Their move: every legal reply that reaches a position you've prepared.
    for (const uci of legalUcis(fen)) {
      const next = playUci(fen, uci);
      if (!next) continue;
      if (rep.has(positionKey(next)) && !seen.has(positionKey(next))) walk(next, [...line, uciToSan(fen, uci)!], [...path, uci], depth);
    }
  };
  walk(START_FEN, [], [], 0);
  // Positions not reachable from the start through your own moves (e.g. added from a set-up position) at the end.
  for (const [key, m] of rep) {
    if (!seen.has(key)) out.push({ fen: m.fen, key, line: [], path: [], depth: 0, san: m.san, uci: m.uci, note: m.note ?? null, source: m.source, status: status(key), due: card.get(key)?.due?.getTime() ?? null });
  }
  return out;
}

/**
 * Moves you're reviewing because you finished a lesson, but that aren't in
 * your repertoire: the review deck asks them, the repertoire page doesn't
 * count them. Adding them makes the two agree.
 */
export async function lessonMovesNotInRepertoire(side: Color): Promise<{ fen: string; uci: string; san: string }[]> {
  const rep = await getRepertoire(side);
  const cards = await db
    .select({ fen: srsCards.fen, uci: srsCards.uci, san: srsCards.san, key: srsCards.positionKey, source: srsCards.source })
    .from(srsCards)
    .where(and(eq(srsCards.deck, "opening"), eq(srsCards.side, side)));
  return cards.filter((c) => c.source.startsWith("lesson") && !rep.has(c.key)).map(({ fen, uci, san }) => ({ fen, uci, san }));
}

/** Where your recent games as this colour left your main repertoire. */
export async function recentLeftBook(side: Color, limit = 40) {
  const rep = await getRepertoire(side);
  if (rep.size === 0) return [];
  const rows = await db.select().from(games).where(eq(games.playerColor, side)).orderBy(desc(games.playedAt)).limit(limit);
  const out: (LeftBook & { gameId: string; title: string; when: number | null })[] = [];
  for (const g of rows) {
    const left = findLeftBook(g.startFen, g.moves, side, rep);
    if (left) out.push({ ...left, gameId: g.id, title: `${g.white} vs ${g.black}`, when: g.playedAt?.getTime() ?? null });
  }
  return out;
}

/** Opening-review answers per week over the last eight weeks: how many, and how many right first time. */
export async function retention(): Promise<{ week: string; reviews: number; right: number }[]> {
  const since = new Date(Date.now() - 56 * 86_400_000);
  const rows = await db
    .select({ rating: reviewLog.rating, at: reviewLog.reviewedAt })
    .from(reviewLog)
    .innerJoin(srsCards, eq(srsCards.id, reviewLog.cardId))
    .where(and(eq(srsCards.deck, "opening"), gte(reviewLog.reviewedAt, since)));
  const weeks = new Map<string, { reviews: number; right: number }>();
  for (const r of rows) {
    const d = new Date(r.at);
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    const key = d.toISOString().slice(0, 10);
    const w = weeks.get(key) ?? { reviews: 0, right: 0 };
    w.reviews++;
    if (r.rating >= 3) w.right++;
    weeks.set(key, w);
  }
  return [...weeks.entries()].sort().map(([week, w]) => ({ week, ...w }));
}

/**
 * Adds your moves from an opening's lessons for one side. Existing different
 * choices are kept and reported, never silently overwritten.
 */
export async function addOpeningToRepertoire(slug: string, side: Color) {
  const o = openingBySlug(slug);
  if (!o) throw new Error("Unknown opening.");
  if (o.category === "trap") throw new Error("Traps aren't added to a repertoire. Add the opening they belong to instead.");
  const existing = await getRepertoire(side);
  let added = 0;
  const conflicts: { san: string; yours: string }[] = [];
  for (const c of o.chapters.filter((ch) => ch.side === side)) {
    const line = replaySan(START_FEN, c.line.map((s) => s.san));
    let fen = START_FEN;
    for (const m of line) {
      if (sideToMove(fen) === side) {
        const have = existing.get(positionKey(fen));
        if (!have) {
          await setRepMove(side, fen, m.uci, `${slug}/${c.id}`);
          existing.set(positionKey(fen), { fen, uci: m.uci, san: uciToSan(fen, m.uci)!, source: `${slug}/${c.id}` });
          added++;
        } else if (uciToSan(fen, have.uci) !== uciToSan(fen, m.uci)) {
          conflicts.push({ san: uciToSan(fen, m.uci)!, yours: have.san });
          break; // the rest of this line follows a different path
        }
      }
      fen = m.fen;
    }
  }
  return { added, conflicts };
}

/**
 * The library openings in your main repertoire for one side (the ones chosen in setup, and any added
 * since), and the ones that could be added. An opening's moves carry its name, so it can be taken
 * out again as a whole: that is how you change your mind about what you play.
 */
export async function repertoireOpenings(side: Color): Promise<{ chosen: { slug: string; name: string; moves: number }[]; library: { slug: string; name: string }[] }> {
  const rows = await db.select({ source: repertoire.source, n: count() }).from(repertoire).where(and(eq(repertoire.side, side), eq(repertoire.set, "main"))).groupBy(repertoire.source);
  const moves = new Map<string, number>();
  for (const r of rows) {
    const slug = r.source.split("/")[0];
    if (r.source.includes("/") && openingBySlug(slug)) moves.set(slug, (moves.get(slug) ?? 0) + r.n);
  }
  const chosen = [...moves].map(([slug, n]) => ({ slug, name: openingBySlug(slug)!.name, moves: n })).sort((a, b) => b.moves - a.moves);
  const library = OPENINGS.filter((o) => o.category !== "trap" && !moves.has(o.slug) && o.chapters.some((c) => c.side === side))
    .map((o) => ({ slug: o.slug, name: o.name }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return { chosen, library };
}

/** Takes an opening's lesson moves out of your main repertoire. Moves you set yourself in the same positions stay; its review cards go with it. */
export async function removeOpeningFromRepertoire(slug: string, side: Color): Promise<{ removed: number }> {
  if (!openingBySlug(slug)) throw new Error("Unknown opening.");
  const where = and(eq(repertoire.side, side), eq(repertoire.set, "main"), like(repertoire.source, `${slug}/%`));
  const [{ n }] = await db.select({ n: count() }).from(repertoire).where(where);
  await db.delete(repertoire).where(where);
  return { removed: n };
}

export interface Gap {
  /** The most played answers at this position, to choose from. */
  answers?: { uci: string; san: string; games: number; score: number }[];
  fen: string;
  /** Moves from the root to the uncovered position, SAN. */
  line: string[];
  /** Share of your games expected to reach it, 0-1. */
  reach: number;
  /** The opponent's move that isn't covered, and its share at that point. */
  reply: string;
}

export interface CoverageResult {
  /** Share of expected positions (where it's your move) that your repertoire answers, 0-1. */
  coverage: number;
  gaps: Gap[];
  source: "lichess" | "masters";
  /** Positions we couldn't get statistics for. */
  incomplete: boolean;
}

/**
 * Walks your repertoire against how opponents actually play (players at your
 * level when a Lichess token is set, masters otherwise). Replies played less
 * than `minShare` of the time are ignored, as are lines deeper than
 * `maxOwnMoves` of your moves (PLAN.md 6.2, level-aware trimming).
 */
export async function coverage(
  side: Color,
  { root = START_FEN, maxOwnMoves = 6, minShare = 0.05, maxNodes = 40, ratings, set = "main", answers = 0 }: { root?: string; maxOwnMoves?: number; minShare?: number; maxNodes?: number; ratings?: number[]; set?: string; answers?: number } = {},
): Promise<CoverageResult> {
  const rep = await getRepertoire(side, set);
  let source: "lichess" | "masters" = "lichess";
  let incomplete = false;
  let nodes = 0;
  let answered = 0;
  let total = 0;
  const gaps: Gap[] = [];

  const stats = async (fen: string): Promise<ExplorerMove[] | null> => {
    if (nodes >= maxNodes) {
      incomplete = true;
      return null;
    }
    nodes++;
    if (source === "lichess") {
      const r = await explore("lichess", fen, { ratings });
      if (r.ok) return r.data.moves;
      if (r.reason === "needs-token") source = "masters";
      else {
        incomplete = true;
        return null;
      }
    }
    const m = await explore("masters", fen);
    if (!m.ok) {
      incomplete = true;
      return null;
    }
    return m.data.moves;
  };

  const walk = async (fen: string, reach: number, own: number, line: string[], via: string | null): Promise<void> => {
    if (sideToMove(fen) === side) {
      if (line.length > 0 || fen !== root) {
        total += reach;
      }
      const mine = rep.get(positionKey(fen));
      if (!mine) {
        if (via) gaps.push({ fen, line, reach, reply: via });
        return;
      }
      if (line.length > 0 || fen !== root) answered += reach;
      if (own >= maxOwnMoves) return;
      const next = playUci(fen, mine.uci);
      if (next) await walk(next, reach, own + 1, [...line, mine.san], null);
      return;
    }
    const moves = await stats(fen);
    if (!moves) return;
    const all = moves.reduce((n, m) => n + m.white + m.draws + m.black, 0);
    if (all === 0) return;
    for (const m of moves) {
      const share = (m.white + m.draws + m.black) / all;
      if (share < minShare) continue;
      const next = playUci(fen, m.uci);
      if (next) await walk(next, reach * share, own, [...line, m.san], m.san);
    }
  };

  await walk(root, 1, 0, [], null);
  gaps.sort((a, b) => b.reach - a.reach);
  // For the biggest gaps, what's played there, so an answer can be picked straight away.
  for (const g of gaps.slice(0, answers)) {
    const r = source === "lichess" ? await explore("lichess", g.fen, { ratings }) : await explore("masters", g.fen);
    if (!r.ok) continue;
    const white = sideToMove(g.fen) === "white";
    g.answers = r.data.moves.slice(0, 4).map((m) => {
      const n = m.white + m.draws + m.black;
      return { uci: m.uci, san: m.san, games: n, score: n ? Math.round(((white ? m.white : m.black) + m.draws / 2) / n * 100) : 0 };
    });
  }
  return { coverage: total === 0 ? 0 : answered / total, gaps: gaps.slice(0, 8), source, incomplete };
}

export interface LeftBook {
  /** Who left the repertoire first. */
  who: "you" | "them";
  ply: number;
  played: string;
  /** Your repertoire move, when you were the one who deviated. */
  expected?: string;
  /** The position where you need a prepared move: before your deviation, or after theirs. */
  fen: string;
}

/** Where a game left your prepared lines, if it was ever in them. */
export function findLeftBook(startFen: string, moves: string[], you: Color, rep: Map<string, RepMove>): LeftBook | null {
  if (startFen !== START_FEN || rep.size === 0) return null;
  let fen = START_FEN;
  let inBook = false;
  let prev: { san: string } | null = null;
  for (let i = 0; i < moves.length && i < 40; i++) {
    const san = uciToSan(fen, moves[i]);
    if (!san) return null;
    if (sideToMove(fen) === you) {
      const mine = rep.get(positionKey(fen));
      if (!mine) {
        // Your turn and nothing prepared: if you were in your lines, the opponent's last move took you out.
        return inBook && prev ? { who: "them", ply: i - 1, played: prev.san, fen } : null;
      }
      if (uciToSan(fen, mine.uci) !== san) return { who: "you", ply: i, played: san, expected: mine.san, fen };
      inBook = true;
    }
    prev = { san };
    fen = playUci(fen, moves[i])!;
  }
  return null;
}
