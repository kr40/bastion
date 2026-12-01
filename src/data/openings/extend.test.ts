import { readFileSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createNodeEngine } from "@/lib/engine/node";
import { START_FEN, playUci, replaySan, uciToSan } from "@/lib/chess/position";

/**
 * A tool for writing opening lessons (PLAN-10): for each line of a list, the engine plays the line on
 * for a number of plies, and the result is printed with White's winning chances after every move.
 * It proposes a continuation; the lesson is still written by hand and checked by the validator.
 *
 *   EXTEND=1 LINES=list.txt OUT=result.txt [DEPTH=18] npx vitest run src/data/openings/extend.test.ts
 *
 * The list has one line each: name|moves in SAN|plies to add (default 8).
 */
describe.skipIf(!process.env.EXTEND)("extend lines with the engine", () => {
  it("plays every line on", async () => {
    const depth = Number(process.env.DEPTH ?? 18);
    const rows = readFileSync(process.env.LINES!, "utf8").split(/\r?\n/).filter((l) => l.trim() && !l.startsWith("#"));
    const engines = Array.from({ length: 4 }, () => createNodeEngine("lite-single"));
    await Promise.all(engines.map((e) => e.whenReady()));
    const out: string[] = new Array(rows.length).fill("");
    let next = 0;
    try {
      await Promise.all(
        engines.map(async (e) => {
          while (next < rows.length) {
            const i = next++;
            const [name, moves, pliesText] = rows[i].split("|");
            const sans = moves.trim().split(/\s+/);
            let steps: ReturnType<typeof replaySan>;
            try {
              steps = replaySan(START_FEN, sans);
            } catch (err) {
              out[i] = `BAD ${name}: ${(err as Error).message}`;
              continue;
            }
            let fen = steps[steps.length - 1].fen;
            const first = await e.analyse(fen, { depth });
            const parts: string[] = [`[${Math.round(first?.lines[0]?.whiteWin ?? 50)}]`];
            let r = first;
            for (let p = 0; p < Number(pliesText ?? 8); p++) {
              const uci = r?.lines[0]?.pv[0];
              if (!uci) break;
              const san = uciToSan(fen, uci);
              const after = playUci(fen, uci);
              if (!san || !after) break;
              fen = after;
              r = await e.analyse(fen, { depth });
              const l = r?.lines[0];
              parts.push(`${san}(${l?.mate != null ? `#${l.mate}` : Math.round(l?.whiteWin ?? 50)})`);
            }
            out[i] = `${name} | ${sans.join(" ")} ${parts.join(" ")}`;
          }
        }),
      );
    } finally {
      engines.forEach((e) => e.destroy());
    }
    if (process.env.OUT) writeFileSync(process.env.OUT, out.join("\n") + "\n");
    else console.log(out.join("\n"));
    expect(out.filter((o) => o.startsWith("BAD"))).toEqual([]);
  }, 3_600_000);
});
