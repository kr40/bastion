// Analyses a game with Stockfish (lite, single-threaded) and prints per-move
// evaluations and classifications. Used to produce honest sample data for the
// design phase; Phase 1 replaces this with the real analysis pipeline.
//
// Usage: node scripts/analyze-game.mjs "1. e4 e5 2. Nf3 ..." [depth]
import { createRequire } from "node:module";
import { Chess } from "chessops/chess";
import { parseFen, makeFen, INITIAL_FEN } from "chessops/fen";
import { parseSan, makeSan } from "chessops/san";
import { makeUci, parseUci } from "chessops/util";

const require = createRequire(import.meta.url);
const initEngine = require("stockfish");

const [, , movetext, depthArg] = process.argv;
const depth = Number(depthArg ?? 16);

const sans = movetext
  .replace(/\d+\.(\.\.)?/g, " ")
  .split(/\s+/)
  .filter((t) => t && !["1-0", "0-1", "1/2-1/2", "*"].includes(t));

// Build positions, failing loudly on any illegal move.
const pos = Chess.fromSetup(parseFen(INITIAL_FEN).unwrap()).unwrap();
const plies = [];
for (const san of sans) {
  const fenBefore = makeFen(pos.toSetup());
  const move = parseSan(pos, san);
  if (!move) throw new Error(`Illegal move ${san} in ${fenBefore}`);
  plies.push({ san: makeSan(pos, move), uci: makeUci(move), fenBefore, turn: pos.turn });
  pos.play(move);
}
const finalFen = makeFen(pos.toSetup());

// Minimal UCI driver.
let listener = () => {};
const engine = initEngine("lite-single", (line) => listener(line));
const send = (cmd) => engine.processCommand(cmd);
const waitFor = (re) =>
  new Promise((resolve) => {
    listener = (line) => {
      if (re.test(line)) resolve(line);
    };
  });

async function analyse(fen) {
  let last = null;
  const done = new Promise((resolve) => {
    listener = (line) => {
      if (line.startsWith("info") && line.includes(" pv ") && line.includes("score")) last = line;
      if (line.startsWith("bestmove")) resolve(line);
    };
  });
  send(`position fen ${fen}`);
  send(`go depth ${depth}`);
  const best = await done;
  // Checkmate or stalemate on the board: no search output.
  if (!last) return { bestUci: null, pv: [], cp: null, mate: 0 };
  const cp = last.match(/score cp (-?\d+)/);
  const mate = last.match(/score mate (-?\d+)/);
  return {
    bestUci: best.split(" ")[1],
    pv: last.split(" pv ")[1].split(" ").slice(0, 6),
    cp: cp ? Number(cp[1]) : null,
    mate: mate ? Number(mate[1]) : null,
  };
}

// Lichess win-probability formula (from the side to move's view).
const winPct = (cp, mate) => {
  if (mate !== null) return mate > 0 ? 100 : 0;
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
};

const uciok = waitFor(/uciok/);
send("uci");
await uciok;
const ready = waitFor(/readyok/);
send("isready");
await ready;

const evals = [];
for (const p of plies) evals.push(await analyse(p.fenBefore));
evals.push(await analyse(finalFen));

const rows = [];
plies.forEach((p, i) => {
  const before = evals[i];
  const after = evals[i + 1];
  const wBefore = winPct(before.cp, before.mate); // mover's view
  const wAfter = 100 - winPct(after.cp, after.mate); // flip: opponent to move
  const loss = Math.max(0, wBefore - wAfter);
  const cls = loss >= 20 ? "blunder" : loss >= 10 ? "mistake" : loss >= 5 ? "inaccuracy" : "";
  const setup = parseFen(p.fenBefore).unwrap();
  const bpos = Chess.fromSetup(setup).unwrap();
  const bestSan = makeSan(bpos, parseUci(before.bestUci));
  // White-perspective score after the move, for the eval graph.
  const sideAfter = p.turn === "white" ? -1 : 1;
  const whiteCp = after.mate !== null ? null : sideAfter * after.cp * -1 * -1;
  // Best line from the position before the move, in SAN.
  const pvSan = [];
  const walk = bpos.clone();
  for (const u of before.pv) {
    const m = parseUci(u);
    if (!m || !walk.isLegal(m)) break;
    pvSan.push(makeSan(walk, m));
    walk.play(m);
  }
  rows.push({
    ply: i + 1,
    san: p.san,
    uci: p.uci,
    best: bestSan,
    bestUci: before.bestUci,
    bestLine: pvSan,
    loss: Number(loss.toFixed(1)),
    cls,
    whiteWinAfter: Number((p.turn === "white" ? wAfter : 100 - wAfter).toFixed(1)),
    afterScore: after.mate !== null ? `M${after.mate}` : after.cp,
    pvAfter: after.pv.join(" "),
    whiteCp,
  });
});

for (const r of rows) {
  const n = Math.ceil(r.ply / 2) + (r.ply % 2 ? ". " : "... ");
  console.log(
    `${n}${r.san.padEnd(7)} best ${r.best.padEnd(7)} loss ${String(r.loss).padStart(5)} ${r.cls.padEnd(10)} whiteWin ${r.whiteWinAfter}`,
  );
}
console.log("\nJSON:" + JSON.stringify({ plies: plies.map((p) => ({ san: p.san, fenBefore: p.fenBefore })), rows, finalFen }));
engine.terminate?.();
process.exit(0);
