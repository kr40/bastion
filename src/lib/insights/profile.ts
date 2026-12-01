import { moveAccuracy } from "@/lib/chess/analysis";
import type { Motif } from "@/lib/analysis/types";
import type { Color, MoveClass } from "@/lib/chess/types";

/**
 * Weakness and style profiles from analysed games (PLAN.md 6.6). Pure
 * functions over plain facts, so they can be tested without a database.
 * Every number here is measured; the wording only reads it out.
 */

export interface PlyFact {
  mover: Color;
  san: string;
  uci: string;
  fenBefore: string;
  fenAfter: string;
  /** Winning chances the mover lost, 0-100. */
  loss: number;
  cls: MoveClass | null;
  book: boolean;
  /** White's winning chances after the move. */
  whiteWin: number;
  /** Facts about the move, only filled in for your mistakes and blunders. */
  motifs?: Motif[];
  /** Seconds left on the mover's clock after the move, when the game has clocks. */
  clock?: number;
}

export interface GameFact {
  id: string;
  title: string;
  you: Color;
  outcome: "win" | "draw" | "loss";
  playedAt: Date | null;
  /** Base time in seconds, when known. */
  baseSeconds: number | null;
  lostOnTime: boolean;
  /** "Italian Game", without the variation. */
  family: string | null;
  plies: PlyFact[];
}

export type Phase = "opening" | "middlegame" | "endgame";

/** Queens, rooks and minor pieces on the board, both sides, in pawns. */
export function pieceMaterial(fen: string): number {
  const v: Record<string, number> = { q: 9, r: 5, b: 3, n: 3 };
  let n = 0;
  for (const ch of fen.split(" ")[0].toLowerCase()) n += v[ch] ?? 0;
  return n;
}

/** Endgame once each side has about a rook and a minor piece or less; opening for the first ten moves. */
export function phaseOf(fen: string, ply: number): Phase {
  if (pieceMaterial(fen) <= 26) return "endgame";
  return ply < 20 ? "opening" : "middlegame";
}

const yours = (g: GameFact) => g.plies.map((p, i) => ({ p, i })).filter(({ p }) => p.mover === g.you);
const view = (g: GameFact, whiteWin: number) => (g.you === "white" ? whiteWin : 100 - whiteWin);
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const pct = (n: number, d: number) => (d ? Math.round((n / d) * 100) : 0);

// ---------- Weaknesses ----------

export interface PhaseAccuracy {
  phase: Phase;
  accuracy: number;
  /** Your moves counted: out of book, in positions that weren't already decided. */
  moves: number;
  /** Mistakes and blunders per 100 of those moves. */
  mistakesPer100: number;
}

/** Your winning chances before ply `i`. */
const before = (g: GameFact, i: number) => view(g, i > 0 ? g.plies[i - 1].whiteWin : 50);

/**
 * Accuracy and mistake rate per phase, only counting positions that were
 * still in the balance (10-90%): once a game is decided nothing can be lost,
 * which would flatter long, lopsided endings.
 */
export function accuracyByPhase(games: GameFact[]): PhaseAccuracy[] {
  const by: Record<Phase, { acc: number[]; mistakes: number }> = {
    opening: { acc: [], mistakes: 0 },
    middlegame: { acc: [], mistakes: 0 },
    endgame: { acc: [], mistakes: 0 },
  };
  for (const g of games) {
    for (const { p, i } of yours(g)) {
      const b = before(g, i);
      if (p.book || b < 10 || b > 90) continue;
      const bucket = by[phaseOf(p.fenBefore, i)];
      bucket.acc.push(moveAccuracy(p.loss));
      if (p.cls === "mistake" || p.cls === "blunder") bucket.mistakes++;
    }
  }
  return (["opening", "middlegame", "endgame"] as Phase[]).map((phase) => ({
    phase,
    accuracy: Math.round(avg(by[phase].acc)),
    moves: by[phase].acc.length,
    mistakesPer100: by[phase].acc.length ? Math.round((by[phase].mistakes / by[phase].acc.length) * 1000) / 10 : 0,
  }));
}

export type MistakeKind =
  | "hangs"
  | "fork"
  | "lineTactic"
  | "material"
  | "allowsMate"
  | "backRank"
  | "missedMate"
  | "missedMaterial"
  | "promotion"
  | "trade"
  | "kingSafety"
  | "habit"
  | "other";

export interface MistakeType {
  kind: MistakeKind;
  count: number;
  /** The most recent example. */
  example: { gameId: string; ply: number; san: string; title: string } | null;
}

export function mistakeKind(motifs: Motif[] | undefined): MistakeKind {
  const m = motifs?.[0];
  if (!m) return "other";
  switch (m.kind) {
    case "allowsMate":
      return m.backRank ? "backRank" : "allowsMate";
    case "hangs":
      return "hangs";
    // Material lost through a longer sequence isn't a piece left to be taken: its own kind.
    case "materialLoss":
      return "material";
    case "fork":
      return "fork";
    case "pin":
    case "skewer":
    case "discovered":
      return "lineTactic";
    case "missedPromotion":
    case "allowsPromotion":
      return "promotion";
    case "tradeWhenBehind":
    case "avoidedTrade":
      return "trade";
    case "kingOpened":
      return "kingSafety";
    case "missedMate":
      return "missedMate";
    case "missedMaterial":
      return "missedMaterial";
    default:
      return "habit";
  }
}

/** Your mistakes and blunders by what went wrong, most frequent first. Games newest first. */
export function mistakeTypes(games: GameFact[]): MistakeType[] {
  const by = new Map<MistakeKind, MistakeType>();
  for (const g of games) {
    for (const { p, i } of yours(g)) {
      if (p.cls !== "mistake" && p.cls !== "blunder") continue;
      const kind = mistakeKind(p.motifs);
      const t = by.get(kind) ?? { kind, count: 0, example: null };
      t.count++;
      t.example ??= { gameId: g.id, ply: i, san: p.san, title: g.title };
      by.set(kind, t);
    }
  }
  return [...by.values()].sort((a, b) => b.count - a.count);
}

export interface OpeningResult {
  family: string;
  as: Color;
  games: number;
  /** Your score, 0-100. */
  score: number;
  /** Your average winning chances after move 12, 0-100: how well you come out of the opening. */
  afterOpening: number | null;
  /** A game in it, newest first, for linking. */
  gameId: string;
}

export function openingResults(games: GameFact[], minGames = 2): OpeningResult[] {
  const by = new Map<string, { family: string; as: Color; games: GameFact[] }>();
  for (const g of games) {
    if (!g.family) continue;
    const key = `${g.you}|${g.family}`;
    const e = by.get(key) ?? { family: g.family, as: g.you, games: [] };
    e.games.push(g);
    by.set(key, e);
  }
  return [...by.values()]
    .filter((e) => e.games.length >= minGames)
    .map((e) => {
      const points = e.games.reduce((n, g) => n + (g.outcome === "win" ? 1 : g.outcome === "draw" ? 0.5 : 0), 0);
      const at12 = e.games.filter((g) => g.plies.length > 24).map((g) => view(g, g.plies[23].whiteWin));
      return {
        family: e.family,
        as: e.as,
        games: e.games.length,
        score: pct(points, e.games.length),
        afterOpening: at12.length ? Math.round(avg(at12)) : null,
        gameId: e.games[0].id,
      };
    })
    .sort((a, b) => b.games - a.games);
}

export interface Conversion {
  /** Games where you were clearly winning (80%+) at some point after move 5. */
  winning: number;
  converted: number;
  /** Games where you were clearly losing (20% or less) at some point. */
  losing: number;
  saved: number;
}

export function conversion(games: GameFact[]): Conversion {
  const c: Conversion = { winning: 0, converted: 0, losing: 0, saved: 0 };
  for (const g of games) {
    const after = g.plies.slice(10).map((p) => view(g, p.whiteWin));
    if (after.length === 0) continue;
    if (Math.max(...after) >= 80) {
      c.winning++;
      if (g.outcome === "win") c.converted++;
    }
    if (Math.min(...after) <= 20) {
      c.losing++;
      if (g.outcome !== "loss") c.saved++;
    }
  }
  return c;
}

export interface TimeTrouble {
  gamesWithClock: number;
  lostOnTime: number;
  blunders: number;
  /** Blunders made with under 10% of the base time (or 20 seconds) left. */
  blundersShortOfTime: number;
}

export function timeTrouble(games: GameFact[]): TimeTrouble {
  const t: TimeTrouble = { gamesWithClock: 0, lostOnTime: 0, blunders: 0, blundersShortOfTime: 0 };
  for (const g of games) {
    const clocked = g.plies.some((p) => p.clock !== undefined);
    if (!clocked) continue;
    t.gamesWithClock++;
    if (g.lostOnTime) t.lostOnTime++;
    const limit = Math.max(20, (g.baseSeconds ?? 0) * 0.1);
    for (const { p } of yours(g)) {
      if (p.cls !== "blunder") continue;
      t.blunders++;
      if (p.clock !== undefined && p.clock < limit) t.blundersShortOfTime++;
    }
  }
  return t;
}

// ---------- Style ----------

export const STYLE_MIN_GAMES = 25;

export type StyleTag = "attacking" | "solid" | "balanced";

export interface StyleProfile {
  games: number;
  enough: boolean;
  castledPct: number;
  /** Average move number you castle on, in games where you castle. */
  castleMove: number | null;
  queenTradePct: number;
  /** Sound sacrifices: material given up for at least two moves without losing winning chances. */
  sacrificesPer10: number;
  /** Your score in open and closed positions (by centre pawns at move 15). */
  open: { games: number; score: number };
  closed: { games: number; score: number };
  avgLength: number;
  /** Share of your moves that are checks or captures. */
  forcingPct: number;
  tag: StyleTag;
  tendencies: string[];
}

function material(fen: string, side: Color): number {
  const v: Record<string, number> = { q: 9, r: 5, b: 3, n: 3, p: 1 };
  let n = 0;
  for (const ch of fen.split(" ")[0]) {
    const val = v[ch.toLowerCase()];
    if (!val) continue;
    n += (ch === ch.toUpperCase()) === (side === "white") ? val : -val;
  }
  return n;
}

const queensOff = (fen: string) => !/[qQ]/.test(fen.split(" ")[0]);

/** d- and e-file pawns still on the board. */
function centrePawns(fen: string): number {
  const rows = fen.split(" ")[0].split("/");
  let n = 0;
  for (const row of rows) {
    let file = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) {
        file += Number(ch);
        continue;
      }
      if ((file === 3 || file === 4) && ch.toLowerCase() === "p") n++;
      file++;
    }
  }
  return n;
}

export function styleProfile(games: GameFact[]): StyleProfile {
  let castled = 0;
  const castleMoves: number[] = [];
  let queenTrades = 0;
  let sacrifices = 0;
  let forcing = 0;
  let moves = 0;
  const open = { games: 0, points: 0 };
  const closed = { games: 0, points: 0 };
  const lengths: number[] = [];

  for (const g of games) {
    lengths.push(Math.ceil(g.plies.length / 2));
    const points = g.outcome === "win" ? 1 : g.outcome === "draw" ? 0.5 : 0;
    const castle = g.plies.findIndex((p) => p.mover === g.you && p.san.startsWith("O-O"));
    if (castle >= 0) {
      castled++;
      castleMoves.push(Math.floor(castle / 2) + 1);
    }
    if (g.plies.slice(0, 40).some((p) => queensOff(p.fenAfter))) queenTrades++;
    const at15 = g.plies[29];
    if (at15) {
      const c = centrePawns(at15.fenAfter);
      if (c <= 1) {
        open.games++;
        open.points += points;
      } else if (c >= 3) {
        closed.games++;
        closed.points += points;
      }
    }
    g.plies.forEach((p, i) => {
      if (p.mover !== g.you) return;
      moves++;
      if (p.san.includes("x") || p.san.includes("+") || p.san.includes("#")) forcing++;
      // A sacrifice: still down material after you've had the chance to recapture, in a
      // position that was in the balance, and the engine says you lost nothing.
      const b = before(g, i);
      const afterReply = g.plies[i + 2]?.fenBefore;
      const afterRecapture = g.plies[i + 4]?.fenBefore;
      if (
        afterReply &&
        afterRecapture &&
        p.loss < 5 &&
        b >= 15 &&
        b <= 85 &&
        material(afterReply, g.you) - material(p.fenBefore, g.you) <= -2 &&
        material(afterRecapture, g.you) - material(p.fenBefore, g.you) <= -2
      ) {
        sacrifices++;
      }
    });
  }

  const n = games.length;
  const castledPct = pct(castled, n);
  const castleMove = castleMoves.length ? Math.round(avg(castleMoves)) : null;
  const queenTradePct = pct(queenTrades, n);
  const sacrificesPer10 = n ? Math.round((sacrifices / n) * 100) / 10 : 0;
  const forcingPct = pct(forcing, moves);
  const openScore = pct(open.points, open.games);
  const closedScore = pct(closed.points, closed.games);

  // Tag from forcing play and sacrifices against trades and early castling. A reading, not a verdict.
  const attack = (forcingPct >= 38 ? 1 : 0) + (sacrificesPer10 >= 2 ? 1 : 0) + (queenTradePct < 25 ? 1 : 0);
  const solid = (castledPct >= 80 && (castleMove ?? 99) <= 10 ? 1 : 0) + (queenTradePct >= 40 ? 1 : 0) + (forcingPct < 26 ? 1 : 0);
  const tag: StyleTag = attack >= 2 && attack > solid ? "attacking" : solid >= 2 && solid > attack ? "solid" : "balanced";

  const tendencies: string[] = [];
  if (castledPct < 60) tendencies.push(`You castle in only ${castledPct}% of your games, so your king often stays in the center.`);
  else if (castleMove && castleMove >= 12) tendencies.push(`You castle late, on move ${castleMove} on average.`);
  else if (castleMove) tendencies.push(`You castle early, usually by move ${castleMove}.`);
  if (forcingPct >= 38) tendencies.push(`You play lots of forcing moves: ${forcingPct}% of your moves are checks or captures.`);
  else if (forcingPct < 26) tendencies.push(`You prefer quiet moves: only ${forcingPct}% of your moves are checks or captures.`);
  if (queenTradePct >= 40) tendencies.push(`The queens come off early in ${queenTradePct}% of your games.`);
  else if (queenTradePct < 20) tendencies.push(`You usually keep the queens on: they come off early in only ${queenTradePct}% of games.`);
  if (sacrificesPer10 >= 2) tendencies.push(`You sacrifice material soundly about ${sacrificesPer10} times every ten games.`);
  if (open.games >= 4 && closed.games >= 4 && Math.abs(openScore - closedScore) >= 15) {
    tendencies.push(
      openScore > closedScore
        ? `You score better in open positions (${openScore}%) than closed ones (${closedScore}%).`
        : `You score better in closed positions (${closedScore}%) than open ones (${openScore}%).`,
    );
  }

  return {
    games: n,
    enough: n >= STYLE_MIN_GAMES,
    castledPct,
    castleMove,
    queenTradePct,
    sacrificesPer10,
    open: { games: open.games, score: openScore },
    closed: { games: closed.games, score: closedScore },
    avgLength: Math.round(avg(lengths)),
    forcingPct,
    tag,
    tendencies,
  };
}

// ---------- Clocks ----------

/** Seconds left after each half-move, from Chess.com / Lichess `[%clk h:mm:ss]` comments. */
export function clocksFromPgn(pgn: string): number[] {
  const out: number[] = [];
  for (const m of pgn.matchAll(/\[%clk (\d+):(\d+):(\d+(?:\.\d+)?)\]/g)) out.push(Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]));
  return out;
}

/** "180+2" or "600" from a PGN TimeControl header, in seconds. */
export function baseSeconds(pgn: string): number | null {
  const m = pgn.match(/\[TimeControl "(\d+)(?:\+\d+)?"\]/);
  return m ? Number(m[1]) : null;
}
