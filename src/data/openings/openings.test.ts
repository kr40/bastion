import { describe, expect, it } from "vitest";
import { createNodeEngine } from "@/lib/engine/node";
import { engineProblems } from "@/lib/openings/validate-engine";
import { structuralProblems } from "@/lib/openings/validate";
import { OPENINGS } from "./index";

describe("opening lessons", () => {
  it("are legal, complete and consistent", () => {
    expect(structuralProblems(OPENINGS)).toEqual([]);
  });

  it("meet the plan's minimum catalogue", () => {
    const count = (c: string) => OPENINGS.filter((o) => o.category === c).length;
    expect(count("white")).toBeGreaterThanOrEqual(3);
    expect(count("vs-e4") + count("vs-d4")).toBeGreaterThanOrEqual(3);
    expect(count("gambit")).toBeGreaterThanOrEqual(4);
    expect(count("trap")).toBeGreaterThanOrEqual(6);
  });
});

// Engine validation: VALIDATE=1 npx vitest run src/data/openings (or npm run validate:lessons).
describe.skipIf(!process.env.VALIDATE)("engine validation", () => {
  it("teaches only sound moves, and every claimed mistake is one", async () => {
    const engines = Array.from({ length: 4 }, () => createNodeEngine("lite-single"));
    await Promise.all(engines.map((e) => e.whenReady()));
    try {
      // ONLY=slug,slug checks just those lessons (while writing them); REPORT=1 also lists every move that loses three points or more.
      // PART=3/12 checks the third twelfth of the library: the whole of it takes most of an hour, and a part
      // can be run again alone when a figure looks like noise (the audit of 28 November 2026 found that the
      // whole library no longer fitted in the ten minutes this test used to be given).
      const only = process.env.ONLY?.split(",").map((x) => x.trim());
      const [part, parts] = (process.env.PART ?? "1/1").split("/").map(Number);
      const list = only ? OPENINGS.filter((o) => only.includes(o.slug)) : OPENINGS.filter((_, i) => i % parts === part - 1);
      const { problems, report, positions } = await engineProblems(list, engines, Number(process.env.DEPTH ?? 18));
      console.log(`Checked ${positions} positions, ${report.length} moves.`);
      if (process.env.REPORT) for (const r of report) if (r.loss >= 3) console.log(`NOTE ${r.where}: ${r.san} ${r.learner ? "(yours)" : "(theirs)"} loses ${r.loss}; engine prefers ${r.best}`);
      for (const p of problems) console.log(`PROBLEM ${p.where}: ${p.message}`);
      expect(problems).toEqual([]);
    } finally {
      engines.forEach((e) => e.destroy());
    }
    // Ten minutes for a part or a few lessons; two hours for the whole library in one go.
  }, process.env.PART || process.env.ONLY ? 600_000 : 7_200_000);
});
