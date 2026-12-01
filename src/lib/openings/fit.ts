import { START_FEN, positionKey, replaySan, uciToSan } from "@/lib/chess/position";
import type { Color } from "@/lib/chess/types";
import type { Opening } from "./types";
import { chapterPositions, moverAt } from "./validate";

/**
 * How a lesson fits your own games (PLAN-4 phase 34): how often you reach
 * each chapter, and the moves where you usually play something other than
 * what the lesson teaches.
 */

export interface FitGame {
  /** Position keys from the start, one per ply played (index 0 is the starting position). */
  keys: string[];
  ucis: string[];
  you: Color;
  /** 1, 0.5 or 0. */
  points: number;
}

export interface GameIndex {
  games: FitGame[];
  /** Position key to the games that reach it, with the ply at which they do. */
  at: Map<string, { g: number; ply: number }[]>;
}

export function indexGames(games: FitGame[]): GameIndex {
  const at = new Map<string, { g: number; ply: number }[]>();
  games.forEach((game, g) => {
    const seen = new Set<string>();
    game.keys.forEach((k, ply) => {
      if (seen.has(k)) return;
      seen.add(k);
      const list = at.get(k);
      if (list) list.push({ g, ply });
      else at.set(k, [{ g, ply }]);
    });
  });
  return { games, at };
}

export interface Leave {
  /** "3…" or "4." then the moves, ready to print. */
  moveNo: string;
  fen: string;
  /** The lesson's move here, and how it has gone when you played it. */
  lesson: string;
  lessonGames: number;
  lessonScore: number | null;
  /** What you play most often instead. */
  played: string;
  playedGames: number;
  playedScore: number;
  /** Games that reached the position. */
  reached: number;
}

export interface OpeningFit {
  /** Games as the lesson's side that reach its starting position (by any covered move order). */
  games: number;
  score: number | null;
  chapters: Record<string, { reached: number; score: number | null }>;
  leaves: Leave[];
}

const CASTLE: Record<string, string> = { e1h1: "e1g1", e1a1: "e1c1", e8h8: "e8g8", e8a8: "e8c8" };
/** Castling is written king-takes-rook by one library and king-two-squares by engines. */
const norm = (uci: string | undefined) => (uci ? (CASTLE[uci] ?? uci) : "");
const pct = (points: number, n: number) => (n === 0 ? null : Math.round((points / n) * 100));

/** Every position from which the lesson is counted as started: its tabiya and the other move orders it covers. */
export function lessonStartKeys(o: Opening): string[] {
  return [o.tabiya, ...(o.covers ?? [])].flatMap((moves) => {
    try {
      const fen = replaySan(START_FEN, moves).at(-1)?.fen;
      return fen ? [positionKey(fen)] : [];
    } catch {
      return [];
    }
  });
}

/** The sides a lesson teaches (gambits and traps have chapters for both). */
export const lessonSides = (o: Opening): Color[] => [...new Set(o.chapters.map((c) => c.side))];

export function openingFit(o: Opening, index: GameIndex): OpeningFit {
  const sides = lessonSides(o);
  const starts = lessonStartKeys(o);
  const tabiyaKey = starts[0];

  // Games through the lesson's starting positions.
  const through = new Set<number>();
  for (const k of starts) for (const hit of index.at.get(k) ?? []) if (sides.includes(index.games[hit.g].you)) through.add(hit.g);
  const throughPoints = [...through].reduce((n, g) => n + index.games[g].points, 0);

  const lines = o.chapters.map((c) => {
    const p = chapterPositions(c);
    return { c, fens: p.fens, ucis: p.ucis, keys: p.fens.map(positionKey) };
  });

  // Each chapter: games that reach the first position no other chapter passes through.
  const chapters: OpeningFit["chapters"] = {};
  lines.forEach((l, n) => {
    const others = new Set(lines.filter((_, m) => m !== n).flatMap((x) => x.keys));
    let d = l.keys.findIndex((k, i) => i >= 1 && !others.has(k));
    if (lines.length === 1 || d < 0) d = Math.max(1, Math.min(l.c.known, l.keys.length - 1));
    const hits = (index.at.get(l.keys[d]) ?? []).filter((h) => index.games[h.g].you === l.c.side);
    chapters[l.c.id] = { reached: hits.length, score: pct(hits.reduce((s, h) => s + index.games[h.g].points, 0), hits.length) };
  });

  // Every move the lesson teaches, by position; then what you played there.
  interface Node {
    fen: string;
    ply: number;
    side: Color;
    lesson: Map<string, string>; // uci to san
    early: boolean;
  }
  const nodes = new Map<string, Node>();
  for (const l of lines) {
    const tabiyaAt = l.keys.indexOf(tabiyaKey);
    l.c.line.forEach((s, i) => {
      if (moverAt(l.fens, i) !== l.c.side || i < 1) return;
      const node = nodes.get(l.keys[i]) ?? { fen: l.fens[i], ply: i, side: l.c.side, lesson: new Map(), early: tabiyaAt >= 0 && i < tabiyaAt };
      node.lesson.set(norm(l.ucis[i]), s.san);
      nodes.set(l.keys[i], node);
    });
  }
  const leaves: Leave[] = [];
  for (const [key, node] of nodes) {
    const hits = (index.at.get(key) ?? []).filter((h) => index.games[h.g].you === node.side);
    if (hits.length < 5) continue;
    const by = new Map<string, { n: number; points: number }>();
    for (const h of hits) {
      const game = index.games[h.g];
      const uci = norm(game.ucis[h.ply]);
      if (!uci) continue;
      const m = by.get(uci) ?? { n: 0, points: 0 };
      m.n++;
      m.points += game.points;
      by.set(uci, m);
    }
    let lessonGames = 0;
    let lessonPoints = 0;
    for (const uci of node.lesson.keys()) {
      lessonGames += by.get(uci)?.n ?? 0;
      lessonPoints += by.get(uci)?.points ?? 0;
    }
    // Before the lesson's starting position, a different move only counts when you do play this opening sometimes.
    if (node.early && lessonGames < 3) continue;
    const other = [...by.entries()].filter(([uci]) => !node.lesson.has(uci)).sort((a, b) => b[1].n - a[1].n)[0];
    if (!other || other[1].n < 5 || other[1].n < hits.length * 0.25) continue;
    const san = uciToSan(node.fen, other[0]) ?? uciToSan(node.fen, Object.entries(CASTLE).find(([, v]) => v === other[0])?.[0] ?? other[0]);
    if (!san) continue;
    const no = Math.floor(node.ply / 2) + 1;
    leaves.push({
      moveNo: node.ply % 2 === 0 ? `${no}.` : `${no}…`,
      fen: node.fen,
      lesson: [...node.lesson.values()].join(" or "),
      lessonGames,
      lessonScore: pct(lessonPoints, lessonGames),
      played: san,
      playedGames: other[1].n,
      playedScore: pct(other[1].points, other[1].n) ?? 0,
      reached: hits.length,
    });
  }
  leaves.sort((a, b) => b.playedGames - a.playedGames);

  return { games: through.size, score: pct(throughPoints, through.size), chapters, leaves: leaves.slice(0, 4) };
}
