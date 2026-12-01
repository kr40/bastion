import { readFileSync, writeFileSync } from "node:fs";
import { it } from "vitest";
import { START_FEN, playUci, replaySan, sideToMove, uciToSan } from "@/lib/chess/position";
import { createNodeEngine } from "@/lib/engine/node";

/**
 * A tool for writing middlegame lessons: for each line "name|fen|uci uci ..." of a list it prints the
 * engine's best move and the score after each listed move (from the mover's side, in pawns), the way
 * strategy.test.ts measures a question.
 *   LINES=list.txt OUT=result.txt npx vitest run src/data/score-positions.test.ts
 * In place of a FEN a line may give "moves:e4 e5 Nf3"; the position after those moves is scored and its FEN printed.
 */
it.skipIf(!process.env.LINES)("scores positions", async () => {
  const rows = readFileSync(process.env.LINES!, "utf8").split(/\r?\n/).filter((l) => l.trim() && !l.startsWith("#"));
  const engine = createNodeEngine("lite-single");
  await engine.whenReady();
  const out: string[] = [];
  const score = async (fen: string) => {
    const r = await engine.analyse(fen, { depth: 18, multiPv: 1, movetime: 8000 });
    const l = r!.lines[0];
    const sign = sideToMove(fen) === "white" ? 1 : -1;
    return { best: l?.pv[0] ?? "", pv: l?.pv ?? [], ww: Math.round(l?.whiteWin ?? 50), pawns: !l ? 0 : l.mate != null ? (l.mate > 0 ? 99 : -99) * sign : (sign * (l.cp ?? 0)) / 100 };
  };
  try {
    for (const row of rows) {
      const [name, where, moves] = row.split("|");
      // The position is a FEN, or "moves:" and the game so far in SAN, in which case the FEN is printed too.
      const fen = where.startsWith("moves:") ? replaySan(START_FEN, where.slice(6).trim().split(/\s+/)).at(-1)!.fen : where;
      const top = await score(fen);
      const parts = [`${name}: ${where.startsWith("moves:") ? `${fen} | ` : ""}best ${uciToSan(fen, top.best)} (${top.best}) ${top.pawns.toFixed(2)}, White's chances ${top.ww}%`];
      for (const m of (moves ?? "").trim().split(/\s+/).filter(Boolean)) {
        const next = playUci(fen, m);
        if (!next) {
          parts.push(`${m} ILLEGAL`);
          continue;
        }
        const s = -(await score(next)).pawns;
        parts.push(`${uciToSan(fen, m)} ${s.toFixed(2)}`);
      }
      out.push(parts.join(" | "));
    }
  } finally {
    engine.destroy();
  }
  writeFileSync(process.env.OUT!, out.join("\n") + "\n");
}, 3_600_000);
