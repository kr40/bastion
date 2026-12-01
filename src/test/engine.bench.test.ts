// Measures batch-analysis speed. Run with: BENCH=1 npx vitest run src/test/engine.bench.test.ts
import os from "node:os";
import { it } from "vitest";
import { tuesdayGamePlies } from "@/data/sample/tuesday-game";
import { createNodeEngine, type NodeFlavor } from "@/lib/engine/node";

const configs: [NodeFlavor, number | undefined, number][] = [
  ["lite-single", undefined, 14],
  ["lite-single", undefined, 16],
  ["lite", Math.max(1, os.cpus().length - 1), 16],
  ["lite", Math.max(1, os.cpus().length - 1), 18],
];

it.skipIf(!process.env.BENCH)("bench", async () => {
  for (const [flavor, threads, depth] of configs) {
    const engine = createNodeEngine(flavor, { threads });
    await engine.whenReady();
    const t = performance.now();
    for (const p of tuesdayGamePlies) await engine.analyse(p.fenBefore, { depth });
    const ms = performance.now() - t;
    console.log(`${flavor} threads=${threads ?? 1} depth=${depth}: ${(ms / tuesdayGamePlies.length).toFixed(0)} ms/position`);
    engine.destroy();
  }
}, 300_000);
