import { writeFileSync } from "node:fs";
import { it } from "vitest";
import { OPENINGS } from "./index";

/**
 * A tool for writing lessons: lists every opening lesson, and with ONLY=slug,slug every chapter of those with its moves.
 *   OUT=list.txt [ONLY=slug,slug] npx vitest run src/data/openings/chapters-list.test.ts
 */
it.skipIf(!process.env.OUT)("lists chapters", () => {
  const only = (process.env.ONLY ?? "").split(",").filter(Boolean);
  const out: string[] = [];
  for (const o of OPENINGS) {
    if (only.length && !only.includes(o.slug)) continue;
    out.push(`== ${o.slug} | ${o.name} | ${o.category} ${o.side} | ${o.chapters.length} chapters`);
    if (only.length) for (const c of o.chapters) out.push(`   ${c.id} [${c.kind} ${c.side} known ${c.known}] ${c.title} :: ${c.line.map((s) => s.san).join(" ")}`);
  }
  writeFileSync(process.env.OUT!, out.join("\n") + "\n");
});
