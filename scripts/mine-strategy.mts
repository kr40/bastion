// Finds middlegame exercises in master games from the reference database (PLAN-4 phase 37).
//
//   npx tsx scripts/mine-strategy.mts [games=600] [per theme=12]
//
// The app must be running (npm run dev): games are read through its own API,
// /api/databases, from the first reference database. For each game the script
// walks the moves and looks for the moment a strategic idea was played: a rook
// taking an open file, a knight landing on an outpost, a pawn lever against a
// chain, a bishop sacrifice on h7, and so on (the detectors below). A moment is
// kept only if the engine agrees the master's move is the best one, clearly
// ahead of the second-best, so each exercise has one answer. Candidates are
// written to data/strategy-candidates.json for a person to choose from; the
// chosen ones live in src/data/strategy-positions.json.
import { writeFileSync } from "node:fs";
import { Chess } from "chessops/chess";
import { makeFen, parseFen } from "chessops/fen";
import { makeSan } from "chessops/san";
import { parseUci, squareFile, squareRank } from "chessops/util";
import type { Color, Role, Square } from "chessops/types";
import { START_FEN, replaySan } from "../src/lib/chess/position";
import { createNodeEngine } from "../src/lib/engine/node";

const API = process.env.OUTPOST_URL ?? "http://localhost:3000";
const WANT_GAMES = Number(process.argv[2] ?? 600);
const PER_THEME = Number(process.argv[3] ?? 12);
const DB = Number(process.env.REF_DB ?? 5);
/** ONLY=theme,theme limits the engine's work to those ideas; LOOK=n is how many moments per wanted position it may look at; OUT is where the result goes. */
const ONLY = process.env.ONLY ? new Set(process.env.ONLY.split(",")) : null;
const LOOK = Number(process.env.LOOK ?? 8);
const OUT = process.env.OUT ?? "data/strategy-candidates.json";

interface GameRow {
  db: number;
  id: number;
  white: string;
  black: string;
  year: number | null;
  event: string;
  result: string;
  avgElo: number | null;
}
interface Candidate {
  theme: string;
  fen: string;
  uci: string;
  san: string;
  /** Details the explanation needs: squares, files. */
  facts: Record<string, string>;
  game: { db: number; id: number; white: string; black: string; year: number | null; event: string; ply: number };
}

const VALUE: Record<Role, number> = { pawn: 1, knight: 3, bishop: 3, rook: 5, queen: 9, king: 100 };
const FILES = "abcdefgh";
const name = (sq: Square) => `${FILES[squareFile(sq)]}${squareRank(sq) + 1}`;
const at = (file: number, rank: number): Square => (rank * 8 + file) as Square;
const inside = (file: number, rank: number) => file >= 0 && file < 8 && rank >= 0 && rank < 8;
const other = (c: Color): Color => (c === "white" ? "black" : "white");
/** 1 for White (pawns move up), -1 for Black. */
const dir = (c: Color) => (c === "white" ? 1 : -1);
/** A square's rank as its owner counts it: 0 is the home rank. */
const rel = (c: Color, rank: number) => (c === "white" ? rank : 7 - rank);

function pieceAt(pos: Chess, file: number, rank: number) {
  return inside(file, rank) ? pos.board.get(at(file, rank)) : undefined;
}
function pawns(pos: Chess, color: Color): { file: number; rank: number }[] {
  const out: { file: number; rank: number }[] = [];
  for (const sq of pos.board.pawn.intersect(pos.board[color])) out.push({ file: squareFile(sq), rank: squareRank(sq) });
  return out;
}
function pieces(pos: Chess, color: Color, role: Role): Square[] {
  return [...pos.board[role].intersect(pos.board[color])];
}
const isDark = (sq: Square) => (squareFile(sq) + squareRank(sq)) % 2 === 0;
/** Is this square attacked by a pawn of that colour? */
function pawnAttacks(pos: Chess, color: Color, file: number, rank: number): boolean {
  const from = rank - dir(color);
  return [file - 1, file + 1].some((f) => {
    const p = pieceAt(pos, f, from);
    return p?.role === "pawn" && p.color === color;
  });
}
/** Could an enemy pawn ever attack this square? (An enemy pawn on a neighbouring file that hasn't passed it yet.) */
function pawnCouldAttack(pos: Chess, enemy: Color, file: number, rank: number): boolean {
  return pawns(pos, enemy).some((p) => Math.abs(p.file - file) === 1 && (enemy === "black" ? p.rank > rank : p.rank < rank));
}
function isPassed(pos: Chess, color: Color, file: number, rank: number): boolean {
  return !pawns(pos, other(color)).some((p) => Math.abs(p.file - file) <= 1 && (color === "white" ? p.rank > rank : p.rank < rank));
}
function isIsolated(pos: Chess, color: Color, file: number): boolean {
  return !pawns(pos, color).some((p) => Math.abs(p.file - file) === 1);
}
function legalCaptureOn(pos: Chess, sq: Square): boolean {
  for (const [, dests] of pos.allDests()) if (dests.has(sq)) return true;
  return false;
}
function kingOf(pos: Chess, color: Color): Square | undefined {
  return pos.board.kingOf(color);
}

/** The ideas looked for. Each gets the position before the move, the move, the position after, and the reply played. */
function detect(before: Chess, uci: string, after: Chess, reply: string | undefined, ply: number): { theme: string; facts: Record<string, string> }[] {
  const mv = parseUci(uci);
  if (!mv || !("from" in mv) || before.isCheck()) return [];
  const me = before.turn;
  const them = other(me);
  const piece = before.board.get(mv.from)!;
  const target = before.board.get(mv.to);
  const capture = !!target;
  const tf = squareFile(mv.to);
  const tr = squareRank(mv.to);
  const out: { theme: string; facts: Record<string, string> }[] = [];
  const hit = (theme: string, facts: Record<string, string> = {}) => out.push({ theme, facts: { square: name(mv.to), file: FILES[tf], ...facts } });
  const myPawns = pawns(before, me);
  const theirPawns = pawns(before, them);
  const pawnsOnFile = (list: { file: number }[], f: number) => list.filter((p) => p.file === f).length;
  const theirKing = kingOf(before, them);
  const myKing = kingOf(before, me);
  const middlegame = ply >= 24 && before.board.queen.size() >= 1;

  if (piece.role === "rook" && !capture && ply >= 24) {
    const mineOnFile = pieces(before, me, "rook").concat(pieces(before, me, "queen")).some((s) => s !== mv.from && squareFile(s) === tf);
    const theirsOnFile = pieces(before, them, "rook").concat(pieces(before, them, "queen")).some((s) => squareFile(s) === tf);
    // A rook takes a file with no pawns on it, before the other side does.
    if (squareFile(mv.from) !== tf && pawnsOnFile(myPawns, tf) === 0 && pawnsOnFile(theirPawns, tf) === 0 && !mineOnFile && !theirsOnFile) hit("open-files");
    // A rook reaches the rank where the other side's pawns started.
    if (rel(me, tr) === 6 && rel(me, squareRank(mv.from)) !== 6 && (theirPawns.filter((p) => p.rank === tr).length >= 2 || (theirKing !== undefined && rel(me, squareRank(theirKing)) === 7))) hit("seventh-rank");
    // A rook lines up against a backward pawn on a half-open file.
    if (squareFile(mv.from) !== tf && pawnsOnFile(myPawns, tf) === 0 && pawnsOnFile(theirPawns, tf) === 1) {
      const p = theirPawns.find((x) => x.file === tf)!;
      const ahead = p.rank - dir(me); // the square in front of it, from its owner's side
      const neighbours = theirPawns.filter((x) => Math.abs(x.file - tf) === 1);
      const leftBehind = neighbours.length > 0 && neighbours.every((x) => (them === "white" ? x.rank > p.rank : x.rank < p.rank));
      if (leftBehind && !pawnAttacks(before, them, p.file, p.rank) && inside(p.file, ahead) && pawnAttacks(before, me, p.file, ahead)) hit("backward-pawn", { pawn: `${FILES[p.file]}${p.rank + 1}` });
    }
  }

  if (piece.role === "knight" && !capture && middlegame) {
    // A knight settles on a square in the other half, guarded by a pawn, that no enemy pawn can ever attack.
    if (rel(me, tr) >= 4 && rel(me, tr) <= 5 && pawnAttacks(before, me, tf, tr) && !pawnCouldAttack(before, them, tf, tr)) {
      const support = [tf - 1, tf + 1].map((f) => ({ f, p: pieceAt(before, f, tr - dir(me)) })).find((x) => x.p?.role === "pawn" && x.p.color === me)!;
      hit("outposts", { support: `${FILES[support.f]}${tr - dir(me) + 1}` });
    }
    // A knight blockades an isolated pawn: it stands on the square right in front of it.
    const behind = pieceAt(before, tf, tr + dir(me));
    if (behind?.role === "pawn" && behind.color === them && isIsolated(before, them, tf) && tf >= 2 && tf <= 5) hit("isolated-pawn", { pawn: `${FILES[tf]}${tr + dir(me) + 1}` });
  }

  if (capture && target!.role === "bishop" && piece.role === "knight" && middlegame) {
    // A knight takes one of two bishops, and you keep both of yours.
    if (pieces(before, them, "bishop").length === 2 && pieces(before, me, "bishop").length === 2) hit("bishop-pair");
  }

  if (piece.role === "bishop" && capture && (target!.role === "bishop" || target!.role === "knight") && ply >= 20) {
    // A bishop blocked by its own pawns is traded off.
    const dark = isDark(mv.from);
    const blocked = myPawns.filter((p) => isDark(at(p.file, p.rank)) === dark);
    const centre = blocked.filter((p) => p.file >= 2 && p.file <= 5).length;
    if (blocked.length >= 5 && centre >= 2 && pieces(before, me, "bishop").length === 2) hit("good-bad-bishops", { count: String(blocked.length), colour: dark ? "dark" : "light" });
  }

  if (capture && (piece.role === "bishop" || piece.role === "knight") && (target!.role === "knight" || target!.role === "bishop") && reply && ply >= 12) {
    // A trade that leaves the other side with doubled pawns: the piece is recaptured by a pawn onto a file that already has one.
    const r = parseUci(reply);
    if (r && "from" in r && r.to === mv.to) {
      const rp = after.board.get(r.from);
      if (rp?.role === "pawn" && squareFile(r.from) !== tf && pawnsOnFile(theirPawns, tf) === 1 && isIsolated(before, them, squareFile(r.from)) === false) {
        hit("doubled-pawns", { from: FILES[squareFile(r.from)] });
      }
    }
  }

  if (piece.role === "pawn" && !capture && middlegame) {
    // A pawn lever at the base of a chain: it attacks an enemy pawn that holds up another and has no pawn to hold it up.
    for (const f of [tf - 1, tf + 1]) {
      const r = tr + dir(me);
      const p = pieceAt(before, f, r);
      if (p?.role !== "pawn" || p.color !== them) continue;
      // The pawn it supports stands diagonally in front of it, from its owner's side.
      const supports = [f - 1, f + 1].some((g) => {
        const q = pieceAt(before, g, r - dir(me));
        return q?.role === "pawn" && q.color === them;
      });
      if (supports && !pawnAttacks(before, them, f, r)) hit("pawn-chains", { base: `${FILES[f]}${r + 1}` });
    }
    // A lever in the centre: the pawn attacks an enemy centre pawn and the position opens.
    for (const f of [tf - 1, tf + 1]) {
      const p = pieceAt(before, f, tr + dir(me));
      if (p?.role === "pawn" && p.color === them && f >= 2 && f <= 5 && tf >= 2 && tf <= 5 && rel(me, tr) >= 3) hit("pawn-breaks", { target: `${FILES[f]}${tr + dir(me) + 1}` });
    }
    // A pawn storm: with the kings on opposite wings, a pawn reaches the pawns in front of the enemy king.
    if (theirKing !== undefined && myKing !== undefined && Math.abs(squareFile(theirKing) - squareFile(myKing)) >= 4 && Math.abs(tf - squareFile(theirKing)) <= 1 && rel(me, tr) >= 4) {
      const contact = [tf - 1, tf + 1].some((f) => {
        const p = pieceAt(before, f, tr + dir(me));
        return p?.role === "pawn" && p.color === them;
      });
      if (contact) hit("pawn-storm");
    }
  }

  if (piece.role === "pawn" && ply >= 36) {
    // A pawn majority makes a passed pawn: after the move there is one on a file where there wasn't.
    const afterMine = pawns(after, me);
    const passedBefore = myPawns.filter((p) => isPassed(before, me, p.file, p.rank)).length;
    const passedAfter = afterMine.filter((p) => isPassed(after, me, p.file, p.rank)).length;
    const wing = (f: number) => (f <= 3 ? 0 : 1);
    const mineOnWing = myPawns.filter((p) => wing(p.file) === wing(tf)).length;
    const theirsOnWing = theirPawns.filter((p) => wing(p.file) === wing(tf)).length;
    if (passedAfter > passedBefore && mineOnWing > theirsOnWing && mineOnWing >= 2) hit("pawn-majorities");
  }

  if ((piece.role === "bishop" || piece.role === "knight" || piece.role === "queen") && !capture && middlegame && theirKing !== undefined) {
    // A piece settles on a hole next to the king: a square beside it that its pawns can no longer guard.
    const kf = squareFile(theirKing);
    const kr = squareRank(theirKing);
    const near = Math.abs(tf - kf) <= 1 && Math.abs(tr - kr) <= 2 && rel(me, tr) === 5;
    const fianchettoGone = pieceAt(before, kf === 6 || kf === 7 ? 6 : 1, them === "black" ? 5 : 2)?.role === "pawn" && pieces(before, them, "bishop").every((b) => isDark(b) !== isDark(mv.to));
    if (near && fianchettoGone && !pawnCouldAttack(before, them, tf, tr) && !legalCaptureOn(after, mv.to)) hit("weak-squares");
  }

  if (capture && target!.role === "pawn" && theirKing !== undefined && middlegame) {
    const kf = squareFile(theirKing);
    const kr = squareRank(theirKing);
    const nextToKing = Math.abs(tf - kf) <= 1 && Math.abs(tr - kr) <= 1;
    const castled = rel(them, kr) === 0 && (kf >= 6 || kf <= 2);
    // The bishop sacrifice on h7 (or h2): bishop takes the rook's pawn with check and the king can take it.
    if (piece.role === "bishop" && (tf === 7 || tf === 0) && rel(me, tr) === 6 && nextToKing && castled && after.isCheck()) hit("greek-gift");
    // Any other piece given up for a pawn in front of the castled king.
    else if (nextToKing && castled && VALUE[piece.role] >= 3 && legalCaptureOn(after, mv.to)) hit("king-attack-sacrifices", { piece: piece.role });
  }
  return out;
}

function sansOf(pgn: string): string[] {
  const body = pgn
    .split("\n")
    .filter((l) => !l.startsWith("["))
    .join(" ")
    .replace(/\{[^}]*\}/g, " ")
    .replace(/\([^)]*\)/g, " ")
    .replace(/\$\d+/g, " ");
  return body
    .split(/\s+/)
    .map((t) => t.replace(/^\d+\.+/, "").replace(/[!?]+$/, ""))
    .filter((t) => t && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(t) && !/^\d+\.*$/.test(t));
}

async function json<T>(url: string): Promise<T> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${r.status} for ${url}`);
  return (await r.json()) as T;
}

// ---- 1. Games ---------------------------------------------------------------------------------------
const games: GameRow[] = [];
for (let page = 0; games.length < WANT_GAMES && page < 60; page++) {
  const r = await json<{ games: GameRow[]; more: boolean }>(`${API}/api/databases?search=1&dbs=${DB}&avgFrom=2600&yearFrom=1985&result=decisive&movesFrom=50&movesTo=160&sort=date&dir=desc&pageSize=200&page=${page}`);
  for (const g of r.games) if (!/blitz|rapid|bullet|online|titled|armageddon|chess\.com|lichess|simul|blind/i.test(g.event)) games.push(g);
  if (!r.more) break;
}
console.log(`${games.length} games to read`);

// ---- 2. Moments -------------------------------------------------------------------------------------
const found: Candidate[] = [];
let read = 0;
for (const g of games.slice(0, WANT_GAMES)) {
  let pgn: string;
  try {
    const r = await fetch(`${API}/api/databases?game=${g.db}-${g.id}`);
    if (!r.ok) continue;
    pgn = await r.text();
  } catch {
    continue;
  }
  let played: { fen: string; uci: string }[];
  try {
    played = replaySan(START_FEN, sansOf(pgn));
  } catch {
    continue;
  }
  read++;
  const fens = [START_FEN, ...played.map((p) => p.fen)];
  const winner: Color | null = g.result === "1-0" ? "white" : g.result === "0-1" ? "black" : null;
  for (let ply = 16; ply < played.length - 1 && ply < 110; ply++) {
    const before = Chess.fromSetup(parseFen(fens[ply]).unwrap()).unwrap();
    // Only the eventual winner's ideas: the move was part of a game that worked.
    if (winner && before.turn !== winner) continue;
    const after = Chess.fromSetup(parseFen(fens[ply + 1]).unwrap()).unwrap();
    for (const d of detect(before, played[ply].uci, after, played[ply + 1]?.uci, ply)) {
      const mv = parseUci(played[ply].uci)!;
      found.push({ theme: d.theme, fen: makeFen(before.toSetup()), uci: played[ply].uci, san: makeSan(before, mv), facts: d.facts, game: { db: g.db, id: g.id, white: g.white, black: g.black, year: g.year, event: g.event, ply } });
    }
  }
}
const byTheme = new Map<string, Candidate[]>();
for (const c of found) byTheme.set(c.theme, [...(byTheme.get(c.theme) ?? []), c]);
console.log(`${read} games read; moments found: ${[...byTheme.entries()].map(([t, l]) => `${t} ${l.length}`).join(", ")}`);

// ---- 3. The engine's opinion ---------------------------------------------------------------------
// Kept: the master's move is the engine's first choice, clearly better than the second (0.6 to 2.2 pawns),
// a quiet move, and the game isn't already decided (unless the move is a sacrifice, which decides it).
const engines = Array.from({ length: 6 }, () => createNodeEngine("lite-single"));
await Promise.all(engines.map((e) => e.whenReady()));
const kept: (Candidate & { score: number; gap: number })[] = [];
const jobs: Candidate[] = [];
for (const [theme, list] of byTheme) {
  if (ONLY && !ONLY.has(theme)) continue;
  // A spread of games rather than many moments from one, and not more than the engine needs to look at.
  const seen = new Set<number>();
  const spread = list.filter((c) => (seen.has(c.game.id) ? false : (seen.add(c.game.id), true)));
  jobs.push(...spread.slice(0, PER_THEME * LOOK));
}
let next = 0;
const have = new Map<string, number>();
await Promise.all(
  engines.map(async (e) => {
    while (next < jobs.length) {
      const c = jobs[next++];
      if ((have.get(c.theme) ?? 0) >= PER_THEME) continue;
      const r = await e.analyse(c.fen, { depth: 18, multiPv: 2, movetime: 8000 });
      const [a, b] = r?.lines ?? [];
      if (!a || a.pv[0] !== c.uci) continue;
      const sign = c.fen.includes(" w ") ? 1 : -1;
      const pawnsOf = (l: typeof a) => (l.mate != null ? (l.mate > 0 ? 99 : -99) * sign : (sign * (l.cp ?? 0)) / 100);
      const score = pawnsOf(a);
      const gap = b ? score - pawnsOf(b) : 9;
      const sacrifice = c.theme === "greek-gift" || c.theme === "king-attack-sacrifices";
      if (gap < 0.6 || score < (sacrifice ? 1.5 : -0.3) || (!sacrifice && score > 2.6)) continue;
      // A teaching example is a quiet move chosen for the idea, not one forced by tactics: no check, no huge
      // margin (that means everything else loses something), and not deep in the endgame.
      if (!sacrifice && (c.san.includes("+") || gap > 2.2 || c.game.ply > (c.theme === "pawn-majorities" ? 110 : 84))) continue;
      if ((have.get(c.theme) ?? 0) >= PER_THEME) continue;
      have.set(c.theme, (have.get(c.theme) ?? 0) + 1);
      kept.push({ ...c, score: Math.round(score * 100) / 100, gap: Math.round(gap * 100) / 100 });
    }
  }),
);
engines.forEach((e) => e.destroy());
kept.sort((x, y) => x.theme.localeCompare(y.theme) || y.gap - x.gap);
writeFileSync(OUT, JSON.stringify(kept, null, 1));
console.log(`Kept: ${[...have.entries()].map(([t, n]) => `${t} ${n}`).join(", ")}`);
console.log(`Written to ${OUT}`);
process.exit(0);
