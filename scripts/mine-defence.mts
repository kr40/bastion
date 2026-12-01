// Finds "only move" defences in master games from the reference database (PLAN-4 phase 37).
//
//   npx tsx scripts/mine-defence.mts [games=300] [wanted=12]
//
// Like mine-strategy.mts, it reads games through the running app's API. It samples middlegame
// positions and keeps those where the side to move isn't in check, exactly one move holds the
// balance, and every other move loses at least two pawns' worth. Written to
// data/defence-candidates.json.
import { writeFileSync } from "node:fs";
import { Chess } from "chessops/chess";
import { parseFen } from "chessops/fen";
import { makeSan } from "chessops/san";
import { parseUci } from "chessops/util";
import { START_FEN, replaySan } from "../src/lib/chess/position";
import { createNodeEngine } from "../src/lib/engine/node";

const API = process.env.OUTPOST_URL ?? "http://localhost:3000";
const WANT_GAMES = Number(process.argv[2] ?? 300);
const WANTED = Number(process.argv[3] ?? 12);
const DB = Number(process.env.REF_DB ?? 5);

interface GameRow {
  db: number;
  id: number;
  white: string;
  black: string;
  year: number | null;
  event: string;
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

const games: GameRow[] = [];
for (let page = 0; games.length < WANT_GAMES && page < 30; page++) {
  const r = (await (await fetch(`${API}/api/databases?search=1&dbs=${DB}&avgFrom=2600&yearFrom=1985&movesFrom=60&movesTo=140&sort=date&dir=desc&pageSize=200&page=${page}`)).json()) as { games: GameRow[]; more: boolean };
  for (const g of r.games) if (!/blitz|rapid|bullet|online|titled|armageddon|chess\.com|lichess|simul|blind/i.test(g.event)) games.push(g);
  if (!r.more) break;
}

interface Job {
  fen: string;
  played: string;
  game: { db: number; id: number; white: string; black: string; year: number | null; event: string; ply: number };
}
const jobs: Job[] = [];
for (const g of games.slice(0, WANT_GAMES)) {
  try {
    const pgn = await (await fetch(`${API}/api/databases?game=${g.db}-${g.id}`)).text();
    const played = replaySan(START_FEN, sansOf(pgn));
    const fens = [START_FEN, ...played.map((p) => p.fen)];
    // Every other move, starting on White's turn in one game and Black's in the next.
    for (let ply = 26 + (g.id % 2); ply < played.length - 1 && ply < 80; ply += 2) {
      const pos = Chess.fromSetup(parseFen(fens[ply]).unwrap()).unwrap();
      if (pos.isCheck() || pos.board.queen.size() === 0) continue;
      jobs.push({ fen: fens[ply], played: played[ply].uci, game: { db: g.db, id: g.id, white: g.white, black: g.black, year: g.year, event: g.event, ply } });
    }
  } catch {
    // A game that can't be read is skipped.
  }
}
console.log(`${games.length} games, ${jobs.length} positions to look at`);

const engines = Array.from({ length: 6 }, () => createNodeEngine("lite-single"));
await Promise.all(engines.map((e) => e.whenReady()));
const kept: unknown[] = [];
const perGame = new Set<number>();
let next = 0;
await Promise.all(
  engines.map(async (e) => {
    while (next < jobs.length && kept.length < WANTED) {
      const j = jobs[next++];
      if (perGame.has(j.game.id)) continue;
      // A quick look first; only a position with one good move gets the full depth.
      const quick = await e.analyse(j.fen, { depth: 12, multiPv: 2 });
      const sign = j.fen.includes(" w ") ? 1 : -1;
      const pawns = (l: { cp?: number | null; mate?: number | null }) => (l.mate != null ? (l.mate > 0 ? 99 : -99) * sign : (sign * (l.cp ?? 0)) / 100);
      const [qa, qb] = quick?.lines ?? [];
      if (!qa || !qb || pawns(qa) - pawns(qb) < 1.8 || pawns(qa) > 1.2 || pawns(qa) < -1.2) continue;
      const deep = await e.analyse(j.fen, { depth: 18, multiPv: 2, movetime: 8000 });
      const [a, b] = deep?.lines ?? [];
      if (!a || !b) continue;
      const score = pawns(a);
      const gap = score - pawns(b);
      // The move holds (about level), nothing else does, and it is the move the master found.
      if (gap < 2 || score > 1 || score < -1 || a.pv[0] !== j.played) continue;
      const pos = Chess.fromSetup(parseFen(j.fen).unwrap()).unwrap();
      const mv = parseUci(a.pv[0])!;
      const san = makeSan(pos, mv);
      // A recapture is the only move for the dullest reason. What's wanted is a quiet move that meets a threat.
      if (san.includes("x")) continue;
      if (perGame.has(j.game.id) || kept.length >= WANTED) continue;
      perGame.add(j.game.id);
      // Was the piece that moved under attack? Ask what the other side could take if it were its move.
      const from = "from" in mv ? mv.from : -1;
      let attacked = false;
      const flipped = Chess.fromSetup({ ...pos.toSetup(), turn: pos.turn === "white" ? "black" : "white", epSquare: undefined });
      if (flipped.isOk) for (const [, dests] of flipped.value.allDests()) if (dests.has(from as never)) attacked = true;
      const piece = "from" in mv ? (pos.board.get(mv.from)?.role ?? "piece") : "piece";
      kept.push({ theme: "defending", fen: j.fen, uci: a.pv[0], san, facts: { piece, attacked: attacked ? "yes" : "no" }, game: j.game, score: Math.round(score * 100) / 100, gap: Math.round(gap * 100) / 100 });
    }
  }),
);
engines.forEach((e) => e.destroy());
writeFileSync("data/defence-candidates.json", JSON.stringify(kept, null, 1));
console.log(`${kept.length} kept; written to data/defence-candidates.json`);
process.exit(0);
