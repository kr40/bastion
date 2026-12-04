import "server-only";
import { and, desc, gte, isNotNull } from "drizzle-orm";
import { db } from "@/db/client";
import { games } from "@/db/schema";
import { FROM_YOUR_GAMES, OPENINGS } from "@/data/openings";
import { START_FEN, gamePositions, positionKey, replaySan } from "@/lib/chess/position";
import type { Color } from "@/lib/chess/types";
import { outcomeOf } from "@/lib/games/outcome";
import { lessonSides, lessonStartKeys } from "@/lib/openings/fit";
import { type ConnectedAccount, accountGamesWhere } from "./accounts";
import type { Period } from "./insights";
import { openingOfLine } from "./openings/names";

/**
 * Your openings, measured (PLAN-4 phase 32): every opening you play and face
 * across your games, how it goes, and whether the library has a lesson for
 * your side of it. This list decides which lessons get written.
 */

export interface OpeningLine {
  /** "Vienna Game" */
  family: string;
  as: Color;
  /** Whose opening it is: the side whose choice gives it its name. */
  choice: "yours" | "theirs";
  games: number;
  wins: number;
  draws: number;
  losses: number;
  /** Your score, 0-100. */
  score: number;
  lastPlayed: number | null;
  /** The most common variations inside the family, with their counts. */
  variations: { name: string; games: number; score: number }[];
  /** A lesson for your side that these games pass through, if the library has one. */
  /** general: written for everyone, with no chapter built from your own games yet. */
  lesson: { slug: string; name: string; general: boolean } | null;
  /** How many of the games pass through that lesson's starting position. */
  covered: number;
  /**
   * When no lesson fits: the library's lesson for this opening all the same. Either your games follow
   * its first moves and then you play something else, or the lesson has a chapter in this opening that
   * your games (or your opponents) leave early. It is the lesson to learn from, not one you already play.
   */
  other: { slug: string; name: string } | null;
}

/** Openings named after Black's choice: as White you face them, as Black you play them. */
const BLACK_CHOICE =
  /defen[cs]e|sicilian|french|caro-kann|pirc|modern|scandinavian|alekhine|petrov|petroff|philidor|indian|benoni|benko|dutch|slav|grünfeld|grunfeld|budapest|englund|nimzowitsch|owen|st\. george|latvian|elephant|two knights|hungarian defen|stafford|borg|polish defen|tarrasch|albin|chigorin|queen's gambit (declined|accepted)|semi-slav/i;

export function whoseChoice(family: string, as: Color): "yours" | "theirs" {
  const black = BLACK_CHOICE.test(family);
  return (as === "black") === black ? "yours" : "theirs";
}

// A game's opening name and the lesson positions it passes through never change: kept in memory.
interface Named {
  family: string;
  name: string;
  keys: string[];
  /** The position after each of the first moves, to see where a game leaves a lesson's line. */
  path: string[];
}
const nameCache = ((globalThis as unknown as { __outpostOpeningNames?: Map<string, Named | null> }).__outpostOpeningNames ??= new Map<string, Named | null>());

let lessonStarts: Map<string, { slug: string; name: string; side: Color; depth: number }[]> | null = null;
/**
 * Each lesson's starting positions (its tabiya and the other move orders it
 * covers), by position, once for every side it has chapters for. Traps are
 * left out: a trap you could fall into isn't a lesson for the opening.
 */
function lessonsByStart() {
  if (lessonStarts) return lessonStarts;
  lessonStarts = new Map();
  for (const o of OPENINGS) {
    if (o.category === "trap") continue;
    const depths = [o.tabiya, ...(o.covers ?? [])].map((m) => m.length);
    lessonStartKeys(o).forEach((k, i) => {
      for (const side of lessonSides(o)) {
        // A gambit lesson is for whoever plays it; the main openings win ties at the same depth.
        const depth = depths[i] - (o.category === "gambit" ? 0.5 : 0);
        lessonStarts!.set(k, [...(lessonStarts!.get(k) ?? []), { slug: o.slug, name: o.name, side, depth }]);
      }
    });
  }
  return lessonStarts;
}

let lessonRoads: Map<string, { slug: string; name: string; side: Color; ply: number; next: string }[]> | null = null;
/**
 * The positions on the way to each lesson's starting position, by position: which lesson passes
 * there, for which side, after how many moves, and the position its line reaches next.
 */
function lessonsOnTheWay() {
  if (lessonRoads) return lessonRoads;
  lessonRoads = new Map();
  for (const o of OPENINGS) {
    // A trap isn't a lesson for the opening, and a gambit is a choice, not the line you were expected to play.
    if (o.category === "trap" || o.category === "gambit") continue;
    for (const moves of [o.tabiya, ...(o.covers ?? [])]) {
      let keys: string[];
      try {
        keys = replaySan(START_FEN, moves).map((s) => positionKey(s.fen));
      } catch {
        continue;
      }
      for (const side of lessonSides(o)) {
        // From the second move on: before that a game has said nothing about which opening it is.
        for (let ply = 2; ply < keys.length; ply++) {
          const k = keys[ply - 1];
          const list = lessonRoads.get(k) ?? [];
          if (!list.some((x) => x.slug === o.slug && x.side === side)) list.push({ slug: o.slug, name: o.name, side, ply, next: keys[ply] });
          lessonRoads.set(k, list);
        }
      }
    }
  }
  return lessonRoads;
}

interface FamilyLesson {
  slug: string;
  name: string;
  side: Color;
  /** Every position the lesson's chapters for that side pass through. */
  keys: Set<string>;
  order: number;
  gambit: boolean;
}
let familyLessons: Map<string, FamilyLesson[]> | null = null;
/** Every lesson, once for each side it has chapters for. */
let sideLessons: FamilyLesson[] = [];
/**
 * The lessons that have a chapter in each opening, by side and family ("black|Sicilian Defense"), each
 * with every position its chapters for that side pass through. A row of the table whose games reach
 * no lesson's starting position still has a lesson when the library has one for that opening: this
 * is how it is found.
 */
function lessonsByFamily() {
  if (familyLessons) return familyLessons;
  familyLessons = new Map();
  sideLessons = [];
  OPENINGS.forEach((o, order) => {
    if (o.category === "trap") return;
    const perSide = new Map<Color, { keys: Set<string>; families: Set<string> }>();
    for (const c of o.chapters) {
      let steps: { fen: string; uci: string }[];
      try {
        steps = replaySan(START_FEN, c.line.map((m) => m.san));
      } catch {
        continue;
      }
      const e = perSide.get(c.side) ?? { keys: new Set<string>(), families: new Set<string>() };
      // Skip ultra-generic first-move positions (ply 1–2 like 1.e4 e5 / 1.d4 e5) when a chapter goes deeper,
      // so narrow sideline lessons don't claim broad parent openings like King's Pawn Game or Englund Declined.
      for (const st of steps.length > 2 ? steps.slice(2) : steps) e.keys.add(positionKey(st.fen));
      const named = openingOfLine(START_FEN, steps.map((st) => st.uci));
      if (named) e.families.add(named.name.split(":")[0].trim());
      perSide.set(c.side, e);
    }
    for (const [side, e] of perSide) {
      const lesson: FamilyLesson = { slug: o.slug, name: o.name, side, keys: e.keys, order, gambit: o.category === "gambit" };
      sideLessons.push(lesson);
      for (const f of e.families) {
        const k = `${side}|${f}`;
        familyLessons!.set(k, [...(familyLessons!.get(k) ?? []), lesson]);
      }
    }
  });
  return familyLessons;
}

/**
 * The lesson for your side of an opening you meet, named as the games list names it, at the position
 * your games reach in it: a lesson with a chapter in that opening (the one that passes through the
 * position, if any does), or failing that any lesson for your side that passes through the position.
 */
export function lessonForOpening(side: Color, name: string, fen: string): { slug: string; name: string } | null {
  const family = name.split(":")[0].trim();
  const inFamily = (lessonsByFamily().get(`${side}|${family}`) ?? []).filter((l) => {
    // Don't map generic 1.e4 e5 ("King's Pawn Game") to narrow anti-early-queen lessons unless the position actually has the queen out.
    if (family === "King's Pawn Game" && l.slug === "early-queen-black") return l.keys.has(positionKey(fen));
    if (/Declined/i.test(name) && /accepted/i.test(l.slug)) return false;
    return true;
  });
  const key = positionKey(fen);
  const rank = (list: FamilyLesson[]) => [...list].sort((x, y) => Number(y.keys.has(key)) - Number(x.keys.has(key)) || Number(x.gambit) - Number(y.gambit) || x.order - y.order)[0];
  const fallback = sideLessons.filter((l) => {
    if (l.side !== side || !l.keys.has(key)) return false;
    if (/Declined/i.test(name) && /accepted/i.test(l.slug)) return false;
    return true;
  });
  const pick = rank(inFamily) ?? rank(fallback);
  return pick ? { slug: pick.slug, name: pick.name } : null;
}

/** How many of a game's first moves stay inside the positions a lesson's chapters pass through. */
function followed(path: string[], keys: Set<string>): number {
  let i = 1;
  while (i < path.length && keys.has(path[i])) i++;
  return i - 1;
}

export async function openingHistory(period: Period = "all", account?: ConnectedAccount | null): Promise<{ lines: OpeningLine[]; games: number; named: number }> {
  const since = period === "year" ? new Date(Date.now() - 365 * 86_400_000) : null;
  const rows = await db
    .select({ id: games.id, startFen: games.startFen, moves: games.moves, you: games.playerColor, result: games.result, playedAt: games.playedAt })
    .from(games)
    .where(and(isNotNull(games.playerColor), since ? gte(games.playedAt, since) : undefined, accountGamesWhere(account)))
    .orderBy(desc(games.playedAt))
    .limit(period === "recent" ? 100 : 50_000);
  const starts = lessonsByStart();
  interface Acc {
    family: string;
    as: Color;
    games: number;
    wins: number;
    draws: number;
    last: number | null;
    vars: Map<string, { games: number; points: number }>;
    lessons: Map<string, { slug: string; name: string; depth: number; n: number }>;
    /** Lessons whose line these games follow and then leave by your own move. */
    others: Map<string, { slug: string; name: string; n: number }>;
    /** The first moves of each game, as positions: to choose among the lessons the opening has. */
    paths: string[][];
  }
  const roads = lessonsOnTheWay();
  const by = new Map<string, Acc>();
  let named = 0;
  for (const g of rows) {
    const outcome = outcomeOf(g.result, g.you);
    if (!g.you || !outcome || g.startFen !== START_FEN) continue;
    // (An entry kept from before the path was stored is read again.)
    if (!nameCache.has(g.id) || nameCache.get(g.id)?.path === undefined && nameCache.get(g.id) !== null) {
      const o = openingOfLine(g.startFen, g.moves);
      const fens = gamePositions(g.startFen, g.moves.slice(0, 16));
      const path = fens.map(positionKey);
      nameCache.set(g.id, o ? { family: o.name.split(":")[0].trim(), name: o.name, keys: path.filter((k) => starts.has(k)), path } : null);
    }
    const n = nameCache.get(g.id);
    if (!n) continue;
    named++;
    const key = `${g.you}|${n.family}`;
    const a: Acc = by.get(key) ?? { family: n.family, as: g.you, games: 0, wins: 0, draws: 0, last: null, vars: new Map(), lessons: new Map(), others: new Map(), paths: [] };
    a.games++;
    a.paths.push(n.path);
    if (outcome === "win") a.wins++;
    if (outcome === "draw") a.draws++;
    const at = g.playedAt?.getTime() ?? null;
    if (at && (!a.last || at > a.last)) a.last = at;
    const v = a.vars.get(n.name) ?? { games: 0, points: 0 };
    v.games++;
    v.points += outcome === "win" ? 1 : outcome === "draw" ? 0.5 : 0;
    a.vars.set(n.name, v);
    // The deepest lesson for your side that this game passes through.
    // Look up against n.path rather than cached n.keys so HMR or lesson updates never leave stale keys in globalThis.
    const mine = (n.path ?? []).flatMap((k) => starts.get(k) ?? []).filter((l) => l.side === g.you).sort((x, y) => y.depth - x.depth)[0];
    if (mine) {
      const l = a.lessons.get(mine.slug) ?? { ...mine, n: 0 };
      l.n++;
      a.lessons.set(mine.slug, l);
    } else {
      // No lesson fits. The deepest lesson line this game follows and then leaves by your own move
      // (path[i] is the position after i moves; White makes the odd-numbered ones).
      let near: { slug: string; name: string; depth: number } | null = null;
      for (let ply = 2; ply + 1 < n.path.length; ply++) {
        const yours = (ply + 1) % 2 === 1 ? "white" : "black";
        if (yours !== g.you) continue;
        for (const l of roads.get(n.path[ply]) ?? []) if (l.side === g.you && l.ply === ply && l.next !== n.path[ply + 1] && (!near || ply > near.depth)) near = { slug: l.slug, name: l.name, depth: ply };
      }
      if (near) {
        const l = a.others.get(near.slug) ?? { slug: near.slug, name: near.name, n: 0 };
        l.n++;
        a.others.set(near.slug, l);
      }
    }
    by.set(key, a);
  }
  const families = lessonsByFamily();
  const lines = [...by.values()]
    .map((a): OpeningLine => {
      const best = [...a.lessons.values()].sort((x, y) => y.n - x.n)[0];
      // Only when it holds for a fair share of the games: one stray game doesn't name a lesson.
      const left = [...a.others.values()].sort((x, y) => y.n - x.n).find((x) => x.n >= Math.max(2, a.games * 0.3));
      // Failing that, the lesson that has a chapter in this very opening: the one these games follow
      // the longest, an opening before a gambit, and the earlier in the library when they are level.
      const inFamily = (families.get(`${a.as}|${a.family}`) ?? [])
        .map((l) => ({ ...l, with: a.paths.reduce((sum, path) => sum + followed(path, l.keys), 0) }))
        .sort((x, y) => Number(x.gambit) - Number(y.gambit) || y.with - x.with || x.order - y.order)[0];
      const other = best ? null : (left ?? inFamily ?? null);
      return {
        family: a.family,
        as: a.as,
        choice: whoseChoice(a.family, a.as),
        games: a.games,
        wins: a.wins,
        draws: a.draws,
        losses: a.games - a.wins - a.draws,
        score: Math.round(((a.wins + a.draws / 2) / a.games) * 100),
        lastPlayed: a.last,
        variations: [...a.vars.entries()]
          .map(([name, v]) => ({ name, games: v.games, score: Math.round((v.points / v.games) * 100) }))
          .sort((x, y) => y.games - x.games)
          .slice(0, 5),
        lesson: best ? { slug: best.slug, name: best.name, general: !FROM_YOUR_GAMES.has(best.slug) } : null,
        covered: best?.n ?? 0,
        other: other ? { slug: other.slug, name: other.name } : null,
      };
    })
    .sort((x, y) => y.games - x.games);
  // A shorter period has fewer games to go by. Where it finds no lesson for an opening and all your
  // games do, the lesson is the same one: an opening does not lose its lesson because you looked at
  // the last hundred games.
  if (period !== "all" && lines.some((l) => !l.lesson && !l.other)) {
    const all = await openingHistory("all");
    for (const l of lines) {
      if (l.lesson || l.other) continue;
      const same = all.lines.find((x) => x.as === l.as && x.family === l.family);
      const found = same?.lesson ?? same?.other;
      if (found) l.other = { slug: found.slug, name: found.name };
    }
  }
  return { lines, games: rows.length, named };
}
