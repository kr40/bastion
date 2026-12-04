import "server-only";
import { and, desc, eq, isNotNull, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { games } from "@/db/schema";
import { buildReview } from "@/lib/analysis/review";
import type { StoredAnalysis } from "@/lib/analysis/types";
import { START_FEN, playUci, positionKey, uciToSan } from "@/lib/chess/position";
import type { Color } from "@/lib/chess/types";
import { type ConnectedAccount, accountGamesWhere } from "./accounts";
import { fetchChesscomGames } from "./import/chesscom";
import { fetchLichessGames } from "./import/lichess";
import type { ImportedGame } from "./import/types";
import { openingOfLine } from "./openings/names";

/** Your score in a game: 1 win, 0.5 draw, 0 loss. */
function scoreFor(result: string, side: Color): number | null {
  if (result === "1/2-1/2") return 0.5;
  if (result === "1-0") return side === "white" ? 1 : 0;
  if (result === "0-1") return side === "black" ? 1 : 0;
  return null;
}

export interface MoveStat {
  uci: string;
  san: string;
  games: number;
  /** The mover's score with this move, 0-100. */
  score: number;
}

interface Tally {
  san: string;
  games: number;
  points: number;
}

/** Counts which moves were played from each position across a set of games, scored for the mover. */
function tallyPositions(list: { startFen: string; moves: string[]; result: string }[], maxPlies = 24) {
  const byPos = new Map<string, Map<string, Tally>>();
  for (const g of list) {
    if (g.startFen !== START_FEN) continue;
    let fen = START_FEN;
    for (let i = 0; i < Math.min(maxPlies, g.moves.length); i++) {
      const uci = g.moves[i];
      const san = uciToSan(fen, uci);
      if (!san) break;
      const mover: Color = i % 2 === 0 ? "white" : "black";
      const key = positionKey(fen);
      const moves = byPos.get(key) ?? new Map<string, Tally>();
      const t = moves.get(uci) ?? { san, games: 0, points: 0 };
      t.games++;
      t.points += scoreFor(g.result, mover) ?? 0.5;
      moves.set(uci, t);
      byPos.set(key, moves);
      fen = playUci(fen, uci)!;
    }
  }
  return byPos;
}

function statsAt(byPos: Map<string, Map<string, Tally>>, fen: string): { total: number; moves: MoveStat[] } {
  const m = byPos.get(positionKey(fen));
  if (!m) return { total: 0, moves: [] };
  const moves = [...m.entries()]
    .map(([uci, t]) => ({ uci, san: t.san, games: t.games, score: Math.round((t.points / t.games) * 100) }))
    .sort((a, b) => b.games - a.games);
  return { total: moves.reduce((n, x) => n + x.games, 0), moves };
}

let myCache: { stamp: string; byPos: Map<string, Map<string, Tally>> } | null = null;

async function gamesImportStamp(): Promise<string> {
  const [s] = await db.select({ n: sql<number>`count(*)`, last: sql<number>`coalesce(max(${games.importedAt}), 0)` }).from(games);
  return `${s?.n ?? 0}|${s?.last ?? 0}`;
}

/** What's been played from a position in your imported games. */
export async function myGamesAt(fen: string) {
  const stamp = await gamesImportStamp();
  if (!myCache || myCache.stamp !== stamp) {
    const rows = await db.select({ startFen: games.startFen, moves: games.moves, result: games.result }).from(games);
    myCache = { stamp, byPos: tallyPositions(rows) };
  }
  return statsAt(myCache.byPos, fen);
}

let oppCache: { stamp: string; asWhite: Map<string, Map<string, Tally>>; asBlack: Map<string, Map<string, Tally>> } | null = null;

/**
 * What your opponents have played against you from a position: only games
 * where the side to move was the other player. Practice games are left out,
 * so the practice opponent never learns from itself.
 */
export async function opponentsAt(fen: string) {
  const stamp = await gamesImportStamp();
  if (!oppCache || oppCache.stamp !== stamp) {
    const rows = await db
      .select({ startFen: games.startFen, moves: games.moves, result: games.result, you: games.playerColor, source: games.source })
      .from(games)
      .where(isNotNull(games.playerColor));
    const real = rows.filter((r) => r.source !== "practice" && r.you);
    oppCache = { stamp, asWhite: tallyPositions(real.filter((r) => r.you === "white")), asBlack: tallyPositions(real.filter((r) => r.you === "black")) };
  }
  // Black to move: the replies come from games where you were White, and the other way round.
  return statsAt(fen.split(" ")[1] === "b" ? oppCache.asWhite : oppCache.asBlack, fen);
}

export interface Facing {
  name: string;
  eco: string | null;
  /** Your colour in these games. */
  as: Color;
  games: number;
  /** Your score, 0-100. */
  score: number;
  fen: string;
  plies: number;
}

let facingCache: { stamp: string; list: Facing[] } | null = null;

/** Openings your opponents keep steering into, worst-scoring and most common first. */
export async function openingsYouFace(account?: ConnectedAccount | null): Promise<Facing[]> {
  const stamp = `${await gamesImportStamp()}|${account?.id ?? "all"}`;
  if (facingCache?.stamp === stamp) return facingCache.list;
  // Project only the columns needed — avoids reading ~40 MB of pgn and analysis JSON.
  const rows = await db
    .select({ startFen: games.startFen, moves: games.moves, result: games.result, playerColor: games.playerColor })
    .from(games)
    .where(and(isNotNull(games.playerColor), accountGamesWhere(account)));
  const groups = new Map<string, Facing & { points: number }>();
  for (const g of rows) {
    const o = openingOfLine(g.startFen, g.moves);
    if (!o || o.plies < 2) continue;
    // Group by the opening family (before the colon) so variations add up.
    const family = o.name.split(":")[0];
    const key = `${g.playerColor}|${family}`;
    const s = scoreFor(g.result, g.playerColor!) ?? 0.5;
    const cur = groups.get(key);
    if (cur) {
      cur.games++;
      cur.points += s;
      if (o.plies < cur.plies) Object.assign(cur, { fen: fenAfter(g.startFen, g.moves, o.plies), plies: o.plies, eco: o.eco });
    } else {
      groups.set(key, { name: family, eco: o.eco, as: g.playerColor!, games: 1, points: s, score: 0, fen: fenAfter(g.startFen, g.moves, o.plies), plies: o.plies });
    }
  }
  const list = [...groups.values()]
    .map((f) => ({ ...f, score: Math.round((f.points / f.games) * 100) }))
    // Points lost below an even 50% score first, so genuinely losing openings lead ahead of winning high-volume ones.
    .sort((a, b) => {
      const lossA = a.games * Math.max(0, 50 - a.score);
      const lossB = b.games * Math.max(0, 50 - b.score);
      return lossB - lossA || a.score - b.score || b.games - a.games;
    });
  facingCache = { stamp, list };
  return list;
}

function fenAfter(start: string, moves: string[], plies: number): string {
  let fen = start;
  for (const m of moves.slice(0, plies)) fen = playUci(fen, m) ?? fen;
  return fen;
}

export interface Leak {
  fen: string;
  key: string;
  played: string;
  best: string;
  bestUci: string;
  times: number;
  /** Average winning chances lost, in points. */
  avgLoss: number;
  moveLabel: string;
  /** 0-based ply of the leak move in the example game, so "See the game" opens right on it. */
  ply: number;
  openingName: string | null;
  gameIds: string[];
}

/** Opening positions (first 12 moves) where you've lost the most ground, from analysed games. */
const OPENING_PLIES = 24;
let leakCache: { key: string; leaks: Leak[] } | null = null;

export async function openingLeaks(limit = 12, account?: ConnectedAccount | null): Promise<Leak[]> {
  const acctWhere = accountGamesWhere(account);
  // The answer only changes when a game is analysed, so it is kept until then (a whole history is thousands of games).
  const [stamp] = await db
    .select({ n: sql<number>`count(*)`, last: sql<number>`max(${games.analysedAt})` })
    .from(games)
    .where(and(eq(games.analysisStatus, "done"), isNotNull(games.playerColor), acctWhere));
  const cacheKey = `${stamp?.n ?? 0}:${stamp?.last ?? 0}:${limit}:${account?.id ?? "all"}`;
  if (leakCache?.key === cacheKey) return leakCache.leaks;
  const rows = await db
    .select({ id: games.id, startFen: games.startFen, moves: games.moves, analysis: games.analysis, playerColor: games.playerColor, white: games.white, black: games.black, result: games.result, termination: games.termination })
    .from(games)
    .where(and(eq(games.analysisStatus, "done"), isNotNull(games.playerColor), acctWhere))
    .orderBy(desc(games.playedAt));
  const leaks = new Map<string, Leak & { total: number }>();
  for (const g of rows) {
    const analysis = g.analysis as StoredAnalysis | null;
    if (!analysis || analysis.positions.length !== g.moves.length + 1) continue;
    // Only the opening is looked at: the first 24 half-moves.
    const review = buildReview({
      startFen: g.startFen,
      moves: g.moves.slice(0, OPENING_PLIES),
      positions: analysis.positions.slice(0, Math.min(g.moves.length, OPENING_PLIES) + 1),
      playerColor: g.playerColor,
      bookPlies: null,
      white: g.white,
      black: g.black,
      result: g.result,
      termination: g.termination,
    });
    for (const p of review.plies.slice(0, OPENING_PLIES)) {
      if (p.mover !== g.playerColor || p.loss < 6) continue;
      const key = `${positionKey(p.fenBefore)}|${p.uci}`;
      const cur = leaks.get(key);
      if (cur) {
        cur.times++;
        cur.total += p.loss;
        cur.gameIds.push(g.id);
        if (!cur.openingName) {
          cur.openingName =
            openingOfLine(g.startFen, g.moves.slice(0, p.index + 1))?.name ??
            openingOfLine(g.startFen, g.moves)?.name ??
            null;
        }
      } else {
        const openingName =
          openingOfLine(g.startFen, g.moves.slice(0, p.index + 1))?.name ??
          openingOfLine(g.startFen, g.moves)?.name ??
          null;
        leaks.set(key, {
          fen: p.fenBefore,
          key,
          played: p.san,
          best: p.best,
          bestUci: p.bestUci,
          times: 1,
          total: p.loss,
          avgLoss: 0,
          moveLabel: `${Math.floor(p.index / 2) + 1}${p.mover === "white" ? "." : "…"}`,
          ply: p.index,
          openingName,
          gameIds: [g.id],
        });
      }
    }
  }
  const out = [...leaks.values()]
    .map((l) => ({ ...l, avgLoss: Math.round((l.total / l.times) * 10) / 10 }))
    .sort((a, b) => b.times * b.avgLoss - a.times * a.avgLoss)
    .slice(0, limit);
  leakCache = { key: cacheKey, leaks: out };
  return out;
}

export interface OpponentLine {
  sans: string[];
  fen: string;
  games: number;
  /** The opponent's score in these games, 0-100. */
  theirScore: number;
}

/** One of their recent games, from their side. */
export interface FormGame {
  result: "win" | "draw" | "loss";
  colour: Color;
  opponent: string;
  date: string | null;
  opening: string | null;
  /** A link to the game: on the site it came from, or in Bastion for a reference game. */
  href: string | null;
}

export interface OpponentReport {
  name: string;
  site: "lichess" | "chesscom" | "database";
  games: number;
  /** Their latest games, newest first. */
  recent: FormGame[];
  asWhite: { firstMoves: MoveStat[]; lines: OpponentLine[] };
  asBlack: { vsE4: MoveStat[]; vsD4: MoveStat[]; lines: OpponentLine[] };
  /** Openings where they score worst (at least two games). */
  weakSpots: { name: string; as: Color; games: number; theirScore: number; fen: string }[];
}

/** Their most common move sequences of a given length when playing `side`. */
function commonLines(list: ImportedGame[], side: Color, plies = 6): OpponentLine[] {
  const groups = new Map<string, OpponentLine & { points: number }>();
  for (const g of list) {
    if (g.playerColor !== side || g.startFen !== START_FEN || g.moves.length < plies) continue;
    let fen = START_FEN;
    const sans: string[] = [];
    for (const uci of g.moves.slice(0, plies)) {
      sans.push(uciToSan(fen, uci) ?? uci);
      fen = playUci(fen, uci)!;
    }
    const key = sans.join(" ");
    const s = scoreFor(g.result, side) ?? 0.5;
    const cur = groups.get(key);
    if (cur) {
      cur.games++;
      cur.points += s;
    } else groups.set(key, { sans, fen, games: 1, points: s, theirScore: 0 });
  }
  return [...groups.values()]
    .filter((l) => l.games >= 2)
    .map((l) => ({ ...l, theirScore: Math.round((l.points / l.games) * 100) }))
    .sort((a, b) => b.games - a.games)
    .slice(0, 5);
}

/** Scouts an opponent from their recent public games. Nothing is stored. */
export async function scoutOpponent(site: "lichess" | "chesscom", username: string): Promise<OpponentReport> {
  const list = site === "lichess" ? await fetchLichessGames(username, 50) : await fetchChesscomGames(username, 50);
  return reportFromGames(list, site, username);
}

/** The report from a list of their games (playerColor = their colour). */
export function reportFromGames(list: ImportedGame[], site: OpponentReport["site"], username: string): OpponentReport {
  const own = list.filter((g) => g.playerColor);
  const asWhiteGames = own.filter((g) => g.playerColor === "white");
  const asBlackGames = own.filter((g) => g.playerColor === "black");
  const byWhite = tallyPositions(asWhiteGames.map((g) => ({ ...g })));
  const byBlack = tallyPositions(asBlackGames.map((g) => ({ ...g })));
  const afterE4 = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1";
  const afterD4 = "rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR b KQkq - 0 1";

  // Opening families where they do worst.
  const fam = new Map<string, { name: string; as: Color; games: number; points: number; fen: string }>();
  for (const g of own) {
    const o = openingOfLine(g.startFen, g.moves);
    if (!o) continue;
    const name = o.name.split(":")[0];
    const key = `${g.playerColor}|${name}`;
    const s = scoreFor(g.result, g.playerColor!) ?? 0.5;
    const cur = fam.get(key);
    if (cur) {
      cur.games++;
      cur.points += s;
    } else fam.set(key, { name, as: g.playerColor!, games: 1, points: s, fen: fenAfter(g.startFen, g.moves, o.plies) });
  }

  return {
    name: own[0] ? (own[0].playerColor === "white" ? own[0].white : own[0].black) : username,
    site,
    games: own.length,
    recent: [...own]
      .sort((a, b) => (b.playedAt?.getTime() ?? 0) - (a.playedAt?.getTime() ?? 0))
      .slice(0, 10)
      .map((g) => {
        const s = scoreFor(g.result, g.playerColor!);
        return {
          result: s === 1 ? "win" : s === 0 ? "loss" : "draw",
          colour: g.playerColor!,
          opponent: g.playerColor === "white" ? g.black : g.white,
          date: g.playedAt ? g.playedAt.toISOString().slice(0, 10) : null,
          opening: g.openingName ?? openingOfLine(g.startFen, g.moves)?.name ?? null,
          href: g.sourceUrl,
        };
      }),
    asWhite: { firstMoves: statsAt(byWhite, START_FEN).moves.slice(0, 4), lines: commonLines(own, "white") },
    asBlack: { vsE4: statsAt(byBlack, afterE4).moves.slice(0, 4), vsD4: statsAt(byBlack, afterD4).moves.slice(0, 4), lines: commonLines(own, "black") },
    weakSpots: [...fam.values()]
      .filter((f) => f.games >= 2)
      .map((f) => ({ name: f.name, as: f.as, games: f.games, theirScore: Math.round((f.points / f.games) * 100), fen: f.fen }))
      .sort((a, b) => a.theirScore - b.theirScore)
      .slice(0, 4),
  };
}

