// Builds src/data/openings/names.json from the lichess-org/chess-openings TSVs
// (CC0, https://github.com/lichess-org/chess-openings) in data-src/openings.
// Each entry is keyed by position (FEN without move counters), so
// transpositions get the right name. Run: node scripts/build-openings.mjs
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { Chess } from "chessops/chess";
import { makeFen } from "chessops/fen";
import { parsePgn } from "chessops/pgn";
import { parseSan } from "chessops/san";

const byPosition = {};
let count = 0;
for (const vol of ["a", "b", "c", "d", "e"]) {
  const lines = readFileSync(`data-src/openings/${vol}.tsv`, "utf8").split("\n").slice(1);
  for (const line of lines) {
    if (!line.trim()) continue;
    const [eco, name, pgn] = line.split("\t");
    const game = parsePgn(pgn)[0];
    const pos = Chess.default();
    let ok = true;
    let plies = 0;
    for (const node of game.moves.mainline()) {
      const m = parseSan(pos, node.san);
      if (!m) {
        ok = false;
        break;
      }
      pos.play(m);
      plies++;
    }
    if (!ok) throw new Error(`Illegal line in ${vol}.tsv: ${pgn}`);
    const key = makeFen(pos.toSetup()).split(" ").slice(0, 4).join(" ");
    // Keep the most specific (longest) name if two lines reach the same position.
    const prev = byPosition[key];
    if (!prev || prev.p < plies) byPosition[key] = { e: eco, n: name, p: plies };
    count++;
  }
}
mkdirSync("src/data/openings", { recursive: true });
writeFileSync("src/data/openings/names.json", JSON.stringify(byPosition));
console.log(`${count} lines, ${Object.keys(byPosition).length} positions`);
