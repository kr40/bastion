// Engine check for a course read from a book (PLAN-4 phase 35, My courses).
//
//   npx tsx scripts/courses/check.mts <raw.json> <out.json> [depth]
//
// raw.json: { ...course header, exercises: [{ n, chapter, fen, line: [uci], ... }] }
// For every exercise the book's first move is compared with the engine's best:
// an exercise passes when the book's move keeps the win (or the mate), and
// other first moves that are just as good are recorded so the solver accepts
// them. Anything that doesn't pass is left out of the course and listed for a
// human to look at; nothing is silently "fixed".
//
// out.json is the course the app reads (data/courses/<id>.json).
import { readFileSync, writeFileSync } from "node:fs";
import { playUci, validateFen } from "@/lib/chess/position";
import { createNodeEngine } from "@/lib/engine/node";
import type { ScoredLine } from "@/lib/engine/uci";

interface RawExercise {
  n: number;
  chapter: string;
  fen: string;
  line: string[];
  [k: string]: unknown;
}

const [, , rawPath, outPath, depthArg] = process.argv;
const depth = Number(depthArg ?? 14);
const raw = JSON.parse(readFileSync(rawPath, "utf8")) as { exercises: RawExercise[]; [k: string]: unknown };

const CASTLE: Record<string, string> = { e1h1: "e1g1", e1a1: "e1c1", e8h8: "e8g8", e8a8: "e8c8" };
const norm = (u: string) => CASTLE[u] ?? u;
const turnOf = (fen: string) => (fen.split(" ")[1] === "b" ? "black" : "white");
/** Win chance for the side to move in the root position, 0-100. */
const forMover = (l: ScoredLine, mover: string) => (mover === "white" ? l.whiteWin : 100 - l.whiteWin);
const mateFor = (l: ScoredLine, mover: string) => (l.mate === null ? null : mover === "white" ? l.mate : -l.mate);

const engines = Array.from({ length: 6 }, () => createNodeEngine("lite-single"));
await Promise.all(engines.map((e) => e.whenReady()));

// Where the book doesn't say whose move it is, a quick look at both sides settles it:
// the side that has the promised mate, or failing that the side that is clearly winning.
{
  const unsure = raw.exercises.filter((ex) => typeof ex.altFen === "string");
  let at = 0;
  await Promise.all(
    engines.map(async (started, slot) => {
      let engine = started;
      while (at < unsure.length) {
        const ex = unsure[at++];
        const look = async (fen: string) => {
          if ("error" in validateFen(fen)) return { mate: null as number | null, win: -1 };
          const r = await engine.analyse(fen, { depth: Math.max(10, depth - 4) });
          const l = r?.lines[0];
          const mover = turnOf(fen);
          return l ? { mate: mateFor(l, mover), win: forMover(l, mover) } : { mate: null, win: -1 };
        };
        try {
          const first = await look(ex.fen);
          const other = await look(ex.altFen as string);
          const want = typeof ex.expectMate === "number" ? ex.expectMate : null;
          const has = (x: { mate: number | null }) => want !== null && x.mate !== null && x.mate > 0 && x.mate <= want;
          const original = ex.fen;
          if (want !== null ? !has(first) && has(other) : other.win > first.win + 20 && other.win >= 80) ex.fen = ex.altFen as string;
          // The side not chosen is kept, for the deeper look to try if the promised mate isn't found.
          ex.otherFen = ex.fen === original ? ex.altFen : original;
        } catch {
          engine.destroy();
          engine = createNodeEngine("lite-single");
          engines[slot] = engine;
          await engine.whenReady();
        }
      }
    }),
  );
  if (unsure.length) console.log(`side to move settled for ${unsure.length} positions`);
}

const results = new Map<number, Record<string, unknown>>();
let next = 0;
await Promise.all(
  engines.map(async (started, slot) => {
    let engine = started;
    while (next < raw.exercises.length) {
      const ex = raw.exercises[next++];
      try {
      // A misread board can be an impossible position, which an engine must never be given.
      if ("error" in validateFen(ex.fen) || (ex.line[0] && !playUci(ex.fen, ex.line[0]))) {
        results.set(ex.n, { illegal: true, loss: 100, rank: null, best: null, bestWin: 0, bookWin: 0, mate: null, bestMate: null, also: [], pv: [], derived: false });
        continue;
      }
      const mover = turnOf(ex.fen);
      const r = await engine.analyse(ex.fen, { depth, multiPv: 4 });
      const lines = r?.lines ?? [];
      const best = lines[0];
      // A scanned solution can fit several moves to the same square: the reading the engine rates highest is the book's.
      if (Array.isArray(ex.candidates) && ex.candidates.length > 1) {
        let top: { line: string[]; win: number } | null = null;
        for (const cand of ex.candidates as string[][]) {
          const hit = lines.find((l) => norm(l.pv[0]) === norm(cand[0]));
          let win = hit ? forMover(hit, mover) : null;
          if (win === null) {
            const next = playUci(ex.fen, cand[0]);
            const after = next ? await engine.analyse(next, { depth: Math.max(8, depth - 4) }) : null;
            win = after?.lines[0] ? forMover(after.lines[0], mover) : -1;
          }
          if (!top || win > top.win) top = { line: cand, win };
        }
        if (top) ex.line = top.line;
      }
      // With no readable book move (a mate chapter whose solution the scan lost), the engine's move stands in.
      const derived = ex.line.length === 0;
      const first = derived ? (best?.pv[0] ?? "") : ex.line[0];
      const book = norm(first);
      const at = lines.findIndex((l) => norm(l.pv[0]) === book);
      let bookLine: ScoredLine | undefined = lines[at];
      let pv: string[] = bookLine?.pv ?? [];
      if (!bookLine && first) {
        // Not among the top four: score the position after the book's move.
        const after = await engine.analyse(playUci(ex.fen, first) ?? ex.fen, { depth });
        bookLine = after?.lines[0];
        pv = [first, ...(after?.lines[0]?.pv ?? [])];
      }
      const bestWin = best ? forMover(best, mover) : 50;
      const bookWin = bookLine ? forMover(bookLine, mover) : 0;
      const bestMate = best ? mateFor(best, mover) : null;
      const bookMate = bookLine ? mateFor(bookLine, mover) : null;
      const loss = Math.max(0, Math.round((bestWin - bookWin) * 10) / 10);
      // Other first moves that do the same job.
      const also = lines
        .filter((l, i) => i !== at && l.pv[0])
        .filter((l) => {
          const m = mateFor(l, mover);
          if (bookMate !== null && bookMate > 0) return m !== null && m > 0 && m <= bookMate;
          return m !== null && m > 0 ? true : forMover(l, mover) >= bookWin - 2 && forMover(l, mover) >= 80;
        })
        .map((l) => norm(l.pv[0]));
      results.set(ex.n, {
        loss,
        rank: at < 0 ? null : at + 1,
        best: best?.pv[0] ?? null,
        bestWin: Math.round(bestWin),
        bookWin: Math.round(bookWin),
        mate: bookMate !== null && bookMate > 0 ? bookMate : null,
        bestMate: bestMate !== null && bestMate > 0 ? bestMate : null,
        also,
        pv,
        derived,
      });
      } catch {
        // The engine gave up on this position (some impossible positions pass every other test): leave it out and start a fresh engine.
        results.set(ex.n, { illegal: true, loss: 100, rank: null, best: null, bestWin: 0, bookWin: 0, mate: null, bestMate: null, also: [], pv: [], derived: false });
        engine.destroy();
        engine = createNodeEngine("lite-single");
        engines[slot] = engine;
        await engine.whenReady();
      }
      if (results.size % 100 === 0) console.log(`${results.size} of ${raw.exercises.length}`);
    }
  }),
);
// A second, deeper look at promised mates the first pass didn't find. Composed problems often turn on a
// waiting move, and a fast search's shortcuts (it assumes passing is never best) can miss exactly those.
{
  const again = raw.exercises.filter((ex) => {
    const c = results.get(ex.n) as { illegal?: boolean; mate: number | null } | undefined;
    return typeof ex.expectMate === "number" && c && !c.illegal && (c.mate === null || c.mate > ex.expectMate);
  });
  let at = 0;
  let found = 0;
  await Promise.all(
    engines.map(async (started, slot) => {
      let engine = started;
      while (at < again.length) {
        const ex = again[at++];
        try {
          // With the side to move unsettled, both are tried.
          const fens = [ex.fen, ...(typeof ex.otherFen === "string" && ex.line.length === 0 && !("error" in validateFen(ex.otherFen)) ? [ex.otherFen] : [])];
          for (const fen of fens) {
            const mover = turnOf(fen);
            const r = await engine.analyse(fen, { depth: depth + 10, multiPv: 2 });
            const best = r?.lines[0];
            const mate = best ? mateFor(best, mover) : null;
            // Only where the engine's mating move is the book's, or the book's couldn't be read.
            if (best && mate !== null && mate > 0 && mate <= (ex.expectMate as number) && (ex.line.length === 0 || norm(ex.line[0]) === norm(best.pv[0]))) {
              const also = (r?.lines ?? [])
                .slice(1)
                .filter((l) => {
                  const m = mateFor(l, mover);
                  return m !== null && m > 0 && m <= mate;
                })
                .map((l) => norm(l.pv[0]));
              ex.fen = fen;
              results.set(ex.n, { loss: 0, rank: 1, best: best.pv[0], bestWin: 100, bookWin: 100, mate, bestMate: mate, also, pv: best.pv, derived: ex.line.length === 0 });
              found++;
              break;
            }
          }
        } catch {
          engine.destroy();
          engine = createNodeEngine("lite-single");
          engines[slot] = engine;
          await engine.whenReady();
        }
      }
    }),
  );
  if (again.length) console.log(`a deeper look found ${found} of ${again.length} promised mates the first pass missed`);
}
engines.forEach((e) => e.destroy());

interface Check {
  loss: number;
  mate: number | null;
  bestMate: number | null;
  best: string | null;
  bestWin: number;
  bookWin: number;
  also: string[];
  pv: string[];
  derived: boolean;
  illegal?: boolean;
}
const checked = raw.exercises.map((ex) => ({ ex, check: results.get(ex.n) as unknown as Check }));
// An exercise fails when the book's move is clearly worse than the best one and no longer wins by itself.
// A book move that still wins is kept even when the engine sees something quicker; the quicker move is accepted too.
// Where the book promises a mate in so many moves, the book's move must deliver one at least that fast.
const failed = checked.filter(({ ex, check: c }) => c.illegal || (c.loss > 12 && c.bookWin < 80) || (typeof ex.expectMate === "number" && (c.mate === null || c.mate > ex.expectMate)));
const failedNs = new Set(failed.map((f) => f.ex.n));
/** A promised mate is played out with the engine's line (the longest defence); otherwise the book's own line. */
function lineOf(ex: RawExercise, c: Check): string[] {
  if (c.derived && typeof ex.expectMate !== "number") return c.pv.slice(0, 1);
  if (typeof ex.expectMate === "number" && c.mate !== null && c.pv.length >= c.mate * 2 - 1) return c.pv.slice(0, c.mate * 2 - 1);
  return ex.line;
}
const { exercises: _all, ...header } = raw;
void _all;
writeFileSync(
  outPath,
  JSON.stringify({
    ...header,
    checked: { depth, passed: checked.length - failed.length, leftOut: [...failedNs] },
    exercises: checked
      .filter(({ ex }) => !failedNs.has(ex.n))
      .map(({ ex, check }) => ({ n: ex.n, chapter: ex.chapter, fen: ex.fen, line: lineOf(ex, check), also: check.also, mate: check.mate, ...(typeof ex.page === "number" ? { page: ex.page } : {}), ...(typeof ex.hint === "string" ? { hint: ex.hint } : {}), ...(typeof ex.explain === "string" ? { explain: ex.explain } : {}), ...(Array.isArray(ex.explainMoves) ? { explainMoves: ex.explainMoves } : {}), ...(ex.explainImg ? { explainImg: ex.explainImg } : {}) })),
  }),
);
console.log(`checked ${checked.length}; ${failed.length} left out:`);
for (const { ex, check: c } of failed) {
  if (c.illegal) {
    console.log(`  ${ex.n} [${ex.chapter}] ${ex.fen} is not a legal position`);
    continue;
  }
  console.log(`  ${ex.n} [${ex.chapter}] ${ex.fen} book ${ex.line.join(" ") || "(none read)"} | best ${c.best} (${c.bestWin}%${c.bestMate ? `, mate ${c.bestMate}` : ""}) book ${c.bookWin}% loss ${c.loss}`);
}
