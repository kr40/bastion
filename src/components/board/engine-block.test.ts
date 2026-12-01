import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/** Every .tsx under a folder, with forward slashes. */
function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? files(p) : p.endsWith(".tsx") ? [p.split("\\").join("/")] : [];
  });
}

/**
 * The owner's rule: every game screen is treated the same. The engine's block (its line, the gear,
 * the lines, the accuracy) is one piece, EngineBlock. A screen that drew one of its parts on its own
 * could leave another part out, which is how the accuracy line came to be on one screen and not on
 * the review. So outside components/board nothing may import the parts.
 */
describe("the engine block is one piece", () => {
  const parts = /from "@\/components\/board\/(EngineLines|AccuracyRow)"/;
  const screens = files("src").filter((f) => !f.includes("/components/board/"));

  it("no screen draws the engine's lines or the accuracy line on its own", () => {
    expect(screens.filter((f) => parts.test(readFileSync(f, "utf8")))).toEqual([]);
  });

  it("the live board draws the block", () => {
    // The review drew it too, on a screen of its own, until PLAN-8's last step removed that screen. Every
    // finished game is on the analysis board now, which has its own engine panel (the eval, the depth and
    // the lines with the tools of an analysis board beside them), drawn in components/analysis.
    expect(readFileSync("src/components/game/GameView.tsx", "utf8")).toContain("<EngineBlock");
  });
});
