import "server-only";
import { openingBySlug } from "@/data/openings";
import { START_FEN, playUci, positionKey, replaySan, sideToMove, uciToSan } from "@/lib/chess/position";
import { moveReason } from "@/lib/chess/reason";
import type { Color } from "@/lib/chess/types";
import { bookMovesAt, getBookSettings } from "./books";
import { analyse } from "./coach/engine";
import { bandsFor, explore } from "./openings/explorer";
import { playerRating } from "./profile";
import { treeAt } from "./refdb";
import { getRepertoire, setRepMove } from "./repertoire";

/**
 * Go deeper (PLAN-3 phase 27): extend a repertoire branch or a lesson's lines
 * further. Your move comes from your repertoire if you have one there, then
 * the opening book, then the most played move in your databases, then what
 * players at your level play; each new move must be within half a pawn of the
 * engine's best (or the engine's move is used). The opponent's common replies
 * branch the tree. Nothing is written until you've seen the preview.
 */

export type MoveSource = "repertoire" | "lesson" | "book" | "database" | "level" | "engine";

export interface Proposal {
  fen: string;
  uci: string;
  san: string;
  source: MoveSource;
  reason: string | null;
  /** The moves from the start, when known. */
  path: string[];
  /** Your current move here, when it's a different one: a conflict to decide. */
  existing: { uci: string; san: string } | null;
}

export interface DeeperOptions {
  side: Color;
  /** Start from here (a position in your repertoire), or from a lesson's starting position. */
  fromPath?: string[];
  slug?: string;
  /** How many moves deep, counted from the start of the game (8 means up to move 8). */
  depth: number;
  /** The opponent's replies played at least this often are followed. */
  minShare?: number;
  maxReplies?: number;
  maxMoves?: number;
}

const ENGINE_MARGIN = 0.5;

/** Opponent replies with their share, from your databases' tree, or the book if the tree has nothing. */
async function replies(fen: string, bookFile: string | null, minShare: number, max: number): Promise<string[]> {
  const t = await treeAt(fen).catch(() => null);
  const moves = t?.moves ?? [];
  const total = moves.reduce((n, m) => n + m.white + m.draws + m.black, 0);
  if (total >= 20) {
    return moves
      .map((m) => ({ uci: m.uci, share: (m.white + m.draws + m.black) / total }))
      .filter((m) => m.share >= minShare)
      .slice(0, max)
      .map((m) => m.uci);
  }
  if (bookFile) {
    try {
      return bookMovesAt(bookFile, fen)
        .filter((m) => m.share >= minShare)
        .slice(0, max)
        .map((m) => m.uci);
    } catch {
      return [];
    }
  }
  return [];
}

/** Candidate moves for your side, best source first. */
async function candidates(fen: string, bookFile: string | null, rating: number): Promise<{ uci: string; source: MoveSource }[]> {
  const out: { uci: string; source: MoveSource }[] = [];
  if (bookFile) {
    try {
      const b = bookMovesAt(bookFile, fen)[0];
      if (b) out.push({ uci: b.uci, source: "book" });
    } catch {
      // A book that can't be read is skipped.
    }
  }
  const t = await treeAt(fen).catch(() => null);
  const top = t?.moves[0];
  if (top) out.push({ uci: top.uci, source: "database" });
  const li = await explore("lichess", fen, { ratings: bandsFor(rating) }).catch(() => null);
  if (li?.ok && li.data.moves[0]) out.push({ uci: li.data.moves[0].uci, source: "level" });
  return out;
}

/** Engine score for the side to move, in pawns. */
const pawns = (l: { cp: number | null; mate: number | null }, fen: string) => {
  const sign = sideToMove(fen) === "white" ? 1 : -1;
  return l.mate !== null ? (l.mate > 0 ? 30 : -30) * sign : (sign * (l.cp ?? 0)) / 100;
};

/** A candidate checked by the engine: kept if within half a pawn of its best, otherwise the engine's own move. */
async function checked(fen: string, list: { uci: string; source: MoveSource }[]): Promise<{ uci: string; source: MoveSource }> {
  const a = await analyse(fen, { depth: 16, multiPv: 1 });
  const best = a.lines[0];
  if (!best) return list[0] ?? { uci: "", source: "engine" };
  const bestScore = pawns(best, fen);
  for (const c of list) {
    if (c.uci === best.pv[0]) return c;
    const next = playUci(fen, c.uci);
    if (!next) continue;
    const r = (await analyse(next, { depth: 14, multiPv: 1 })).lines[0];
    if (r && bestScore - -pawns(r, next) <= ENGINE_MARGIN) return c;
  }
  return { uci: best.pv[0], source: "engine" };
}

/** Builds the proposed moves. */
export async function proposeDeeper(o: DeeperOptions): Promise<{ proposals: Proposal[]; startFen: string }> {
  const minShare = o.minShare ?? 0.15;
  const maxReplies = o.maxReplies ?? 2;
  const maxMoves = o.maxMoves ?? 40;
  const rep = await getRepertoire(o.side);
  const { books, practice } = await getBookSettings();
  const bookFile = (books.find((b) => b.id === practice) ?? books[0])?.path ?? null;
  const rating = await playerRating();

  // Where to start, and the lesson's own moves (they come first, as "lesson").
  let startPath: string[] = o.fromPath ?? [];
  const lessonMoves = new Map<string, string>();
  // The opponent's moves in the lesson's lines, followed as well as the common replies.
  const lessonReplies = new Map<string, Set<string>>();
  if (o.slug) {
    const opening = openingBySlug(o.slug);
    if (opening) {
      startPath = replaySan(START_FEN, opening.tabiya).map((m) => m.uci);
      for (const c of opening.chapters.filter((ch) => ch.side === o.side)) {
        let fen = START_FEN;
        for (const m of replaySan(START_FEN, c.line.map((s) => s.san))) {
          const k = positionKey(fen);
          if (sideToMove(fen) === o.side) {
            if (!lessonMoves.has(k)) lessonMoves.set(k, m.uci);
          } else lessonReplies.set(k, (lessonReplies.get(k) ?? new Set()).add(m.uci));
          fen = m.fen;
        }
      }
    }
  }
  let startFen = START_FEN;
  for (const u of startPath) startFen = playUci(startFen, u) ?? startFen;

  const proposals: Proposal[] = [];
  // Your moves on the way to the starting position go in too, so the lines connect to the start of the game.
  {
    let fen = START_FEN;
    for (const [i, u] of startPath.entries()) {
      if (sideToMove(fen) === o.side && !rep.has(positionKey(fen))) {
        proposals.push({ fen, uci: u, san: uciToSan(fen, u) ?? u, source: o.slug ? "lesson" : "repertoire", reason: moveReason(fen, u), path: startPath.slice(0, i), existing: null });
      }
      fen = playUci(fen, u) ?? fen;
    }
  }
  const seen = new Set<string>();
  const queue: { fen: string; path: string[] }[] = [{ fen: startFen, path: startPath }];
  while (queue.length && proposals.length < maxMoves) {
    const { fen, path } = queue.shift()!;
    if (path.length >= o.depth * 2) continue;
    const key = positionKey(fen);
    if (seen.has(key)) continue;
    seen.add(key);
    if (sideToMove(fen) === o.side) {
      const mine = rep.get(key);
      const lesson = lessonMoves.get(key);
      let pick: { uci: string; source: MoveSource };
      if (mine) pick = { uci: mine.uci, source: "repertoire" };
      else if (lesson) pick = { uci: lesson, source: "lesson" };
      else pick = await checked(fen, await candidates(fen, bookFile, rating));
      if (!pick.uci) continue;
      const next = playUci(fen, pick.uci);
      if (!next) continue;
      if (pick.source !== "repertoire") {
        proposals.push({
          fen,
          uci: pick.uci,
          san: uciToSan(fen, pick.uci) ?? pick.uci,
          source: pick.source,
          reason: moveReason(fen, pick.uci),
          path,
          existing: null,
        });
      }
      queue.push({ fen: next, path: [...path, pick.uci] });
    } else {
      const fromLesson = [...(lessonReplies.get(key) ?? [])];
      const common = await replies(fen, bookFile, minShare, maxReplies);
      for (const r of [...fromLesson, ...common.filter((c) => !fromLesson.includes(c))]) {
        const next = playUci(fen, r);
        if (next) queue.push({ fen: next, path: [...path, r] });
      }
    }
  }
  return { proposals, startFen };
}

/** The book's lines for a side as a preview, with conflicts where your repertoire already has a different move. */
export async function previewMoves(side: Color, moves: { fen: string; uci: string; source: MoveSource }[]): Promise<Proposal[]> {
  const rep = await getRepertoire(side);
  return moves.map((m) => {
    const mine = rep.get(positionKey(m.fen));
    const conflict = mine && uciToSan(m.fen, mine.uci) !== uciToSan(m.fen, m.uci);
    return {
      ...m,
      san: uciToSan(m.fen, m.uci) ?? m.uci,
      reason: moveReason(m.fen, m.uci),
      path: [],
      existing: conflict ? { uci: mine!.uci, san: mine!.san } : null,
    };
  }).filter((p) => p.existing || !rep.has(positionKey(p.fen)));
}

/**
 * Writes the moves you accepted. Conflicts are only written where you chose
 * the new move ("take"); your own move stays everywhere else.
 */
export async function applyMoves(side: Color, moves: { fen: string; uci: string; source: string }[], take: Set<string>): Promise<{ added: number; replaced: number; kept: number }> {
  const rep = await getRepertoire(side);
  let added = 0;
  let replaced = 0;
  let kept = 0;
  for (const m of moves) {
    const key = positionKey(m.fen);
    const mine = rep.get(key);
    if (mine && uciToSan(m.fen, mine.uci) !== uciToSan(m.fen, m.uci)) {
      if (!take.has(key)) {
        kept++;
        continue;
      }
      replaced++;
    } else if (mine) continue;
    else added++;
    await setRepMove(side, m.fen, m.uci, m.source.slice(0, 80));
  }
  return { added, replaced, kept };
}
