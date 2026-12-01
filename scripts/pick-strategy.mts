// Chooses the positions the middlegame lessons use (PLAN-4 phase 37) from what the miners found.
//
//   npx tsx scripts/pick-strategy.mts
//
// Reads data/strategy-candidates.json and data/defence-candidates.json (from mine-strategy.mts and
// mine-defence.mts) and writes src/data/strategy-positions.json: four positions for each idea, from
// four different games, with both colours to move where the candidates allow it. The planning lesson
// takes one further position each from four of the ideas, and the bishop sacrifice on h7 is topped up
// from the puzzle collection, because it is rare in games between masters.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createClient } from "@libsql/client";
import { Chess } from "chessops/chess";
import { makeFen, parseFen } from "chessops/fen";
import { makeSan } from "chessops/san";
import { parseUci } from "chessops/util";
import { createNodeEngine } from "../src/lib/engine/node";

interface Candidate {
  theme: string;
  idea?: string;
  fen: string;
  uci: string;
  san: string;
  facts: Record<string, string>;
  game?: { db: number; id: number; white: string; black: string; year: number | null; event: string; ply: number };
  gap?: number;
}
const PER = 4;
const read = (file: string): Candidate[] => (existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : []);
const found = [...read("data/strategy-candidates.json"), ...read("data/strategy-candidates-2.json"), ...read("data/defence-candidates.json")];

// The lesson validator asks the engine once, for its single best move. A position is only usable if that
// answer is the master's move every time, so each candidate is asked twice more, the same way.
const engines = Array.from({ length: 6 }, () => createNodeEngine("lite-single"));
await Promise.all(engines.map((e) => e.whenReady()));
const steady = new Set<string>();
const seenFen = new Set<string>();
const queue = found.filter((c) => (seenFen.has(c.fen) ? false : (seenFen.add(c.fen), true)));
let next = 0;
await Promise.all(
  engines.map(async (e) => {
    while (next < queue.length) {
      const c = queue[next++];
      let ok = true;
      for (let i = 0; i < 2 && ok; i++) {
        const r = await e.analyse(c.fen, { depth: 18, multiPv: 1, movetime: 8000 });
        ok = r?.lines[0]?.pv[0] === c.uci;
      }
      if (ok) steady.add(c.fen);
    }
  }),
);
engines.forEach((e) => e.destroy());
const all = queue.filter((c) => steady.has(c.fen));
console.log(`${all.length} of ${queue.length} candidates give the same answer every time`);
const byTheme = new Map<string, Candidate[]>();
for (const c of all) byTheme.set(c.theme, [...(byTheme.get(c.theme) ?? []), c]);

const chosen: Candidate[] = [];
const used = new Set<string>();
const turn = (c: Candidate) => c.fen.split(" ")[1];
function take(theme: string, n: number, as = theme): Candidate[] {
  const pool = (byTheme.get(theme) ?? []).filter((c) => !used.has(c.fen));
  const picked: Candidate[] = [];
  const games = new Set<number>();
  // Alternate the side to move while both are available.
  while (picked.length < n && pool.length) {
    const want = picked.length % 2 === 0 ? "w" : "b";
    const i = Math.max(0, pool.findIndex((c) => turn(c) === want && !games.has(c.game?.id ?? -1)));
    const [c] = pool.splice(i, 1);
    if (games.has(c.game?.id ?? -1)) continue;
    games.add(c.game?.id ?? -1);
    used.add(c.fen);
    picked.push(as === theme ? c : { ...c, theme: as, idea: theme });
  }
  return picked;
}

const THEMES = ["open-files", "seventh-rank", "outposts", "good-bad-bishops", "bishop-pair", "weak-squares", "isolated-pawn", "doubled-pawns", "backward-pawn", "pawn-chains", "pawn-majorities", "pawn-breaks", "king-attack-sacrifices", "pawn-storm", "defending"];
for (const t of THEMES) chosen.push(...take(t, PER));
chosen.push(...take("greek-gift", 2));
for (const t of ["open-files", "outposts", "pawn-breaks", "pawn-majorities"]) chosen.push(...take(t, 1, "making-a-plan"));

// The bishop sacrifice on h7 or h2 from the Lichess puzzle collection: the textbook French and Colle positions.
const db = createClient({ url: process.env.DATABASE_URL ?? "file:./data/outpost.db" });
for (const id of ["STXjy", "y2qsZ", "CWILG"]) {
  const r = (await db.execute({ sql: "select fen, moves from puzzles where id = ?", args: [id] })).rows[0];
  if (!r) continue;
  const moves = String(r.moves).split(" ");
  const pos = Chess.fromSetup(parseFen(String(r.fen)).unwrap()).unwrap();
  pos.play(parseUci(moves[0])!);
  const mv = parseUci(moves[1])!;
  chosen.push({ theme: "greek-gift", fen: makeFen(pos.toSetup()), uci: moves[1], san: makeSan(pos, mv), facts: { square: moves[1].slice(2, 4) } });
}

const out = chosen.map((c) => ({ theme: c.theme, ...(c.idea ? { idea: c.idea } : {}), fen: c.fen, answers: [c.uci], san: c.san, facts: c.facts, ...(c.game ? { game: c.game } : {}) }));
writeFileSync("src/data/strategy-positions.json", `${JSON.stringify(out, null, 1)}\n`);
const count = new Map<string, number>();
for (const c of out) count.set(c.theme, (count.get(c.theme) ?? 0) + 1);
console.log([...count.entries()].map(([t, n]) => `${t} ${n}`).join(", "));
process.exit(0);
