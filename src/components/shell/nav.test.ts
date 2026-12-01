import { readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { DESTINATIONS, FOOTER_ITEMS, MENU, REACHED_FROM, TODAY, activeGroup, activeHref, shownItems, tabsOf } from "./nav";

/** Every page route under src/app, as a URL path ("/games/[id]" for dynamic ones). */
function pageRoutes(dir = path.join(process.cwd(), "src", "app"), base = ""): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) {
      if (name === "api") continue;
      out.push(...pageRoutes(full, `${base}/${name}`));
    } else if (name === "page.tsx") out.push(base || "/");
  }
  return out;
}

// Pages reached from a list or another screen by design: one game, one player, one lesson and so on.
const DETAIL_PAGES = [
  "/games/[id]",
  // One of the "Famous games", reached from their list.
  "/learn/games/[id]",
  "/games/[id]/first-look",
  "/learn/my-courses/[id]",
  "/learn/my-courses/[id]/solve",
  "/learn/my-courses/[id]/chapter/[chapter]",
  "/learn/my-courses/[id]/read",
  "/games/databases/mine/[id]",
  // "Reviewed games", the database the app keeps itself, and a game of it: reached from Mine, like any database.
  "/games/databases/mine/reviewed",
  "/games/databases/mine/reviewed/[id]",
  "/games/players/[key]",
  "/games/events/view",
  "/games/print",
  "/games/guess",
  "/learn/[slug]",
  "/learn/[slug]/[chapter]",
  "/learn/[slug]/sheet",
  "/learn/[slug]/warm-up",
  "/learn/endgames/[id]",
  "/learn/strategy/[id]",
  "/train/basics/[id]",
  "/train/tactics/[theme]",
  "/path/test/[id]",
  "/watch/[tour]",
  "/watch/videos/[id]",
  "/welcome",
  // Reached from Help and from search.
  "/help/glossary",
  "/design",
];

describe("the menu", () => {
  // An entry, its tabs, and the two screens that open from another screen.
  const menuHrefs = [TODAY, ...MENU.flatMap((g) => g.items.flatMap((i) => [i, ...(i.tabs ?? [])])), ...FOOTER_ITEMS, ...REACHED_FROM].map((i) => i.href);

  it("points only at pages that exist", () => {
    const routes = pageRoutes();
    for (const href of menuHrefs) expect(routes, href).toContain(href);
  });

  it("lists every screen that isn't a detail page", () => {
    const missing = pageRoutes().filter((r) => !menuHrefs.includes(r) && !DETAIL_PAGES.includes(r));
    expect(missing).toEqual([]);
  });

  it("gives each jump key to one screen", () => {
    const keys = DESTINATIONS.filter((d) => d.key).map((d) => d.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("marks the entry a page belongs to, a tab marking its entry", () => {
    expect(activeHref("/games/databases/eco")).toBe("/games/databases");
    expect(activeHref("/games/databases")).toBe("/games/databases");
    expect(activeHref("/games/abc123")).toBe("/games");
    // A famous game is under "Famous games", not under the opening lessons, whose address begins the same way.
    expect(activeHref("/learn/games/opera-game")).toBe("/learn/games");
    // The lists of puzzles have their own entry; a solving screen and the daily puzzle are under Puzzles.
    expect(activeHref("/train/puzzles/themes")).toBe("/train/puzzles/themes");
    expect(activeHref("/train/puzzles/openings")).toBe("/train/puzzles/themes");
    expect(activeHref("/train/puzzles/daily")).toBe("/train/puzzles");
    expect(activeHref("/train/puzzles")).toBe("/train/puzzles");
    // A reviewed game of someone else's is under Databases, so the menu stays there and not on your own games.
    expect(activeHref("/games/databases/mine/reviewed/pgn-abc123")).toBe("/games/databases");
    expect(activeHref("/games/players/compare")).toBe("/games/players");
    expect(activeHref("/games/players/some-player")).toBe("/games/players");
    // The lists of lessons are tabs of one entry, "Lessons": an opening lesson, a tactic lesson and an ending all mark it.
    expect(activeHref("/learn/caro-kann/advance")).toBe("/learn/everything");
    expect(activeHref("/train/basics")).toBe("/learn/everything");
    expect(activeHref("/learn/endgames/lucena")).toBe("/learn/everything");
    expect(tabsOf("/learn/everything").map((t) => t.label)).toEqual(["All", "Openings", "Checkmates and tactics", "Middlegame and strategy", "Endgames"]);
    expect(activeHref("/train/openings/timed")).toBe("/train/openings");
    expect(activeHref("/progress")).toBe("/games/insights");
    expect(activeHref("/learn/prep/leaks")).toBe("/games/openings");
    expect(activeHref("/train/vision")).toBe("/train/drills");
    expect(activeGroup("/train/punish")?.id).toBe("games");
    expect(tabsOf("/games/insights").map((t) => t.label)).toEqual(["Overall", "Results", "Mistakes", "Style", "Habits", "Progress"]);
    expect(tabsOf("/games")).toEqual([]);
    expect(activeHref("/")).toBe("/");
    expect(activeGroup("/learn/prep/board")?.id).toBe("repertoire");
    expect(activeGroup("/settings")).toBeNull();
    expect(tabsOf("/watch").map((t) => t.label)).toEqual(["Live games", "Videos and chess TV", "News"]);
    expect(activeHref("/watch/videos")).toBe("/watch");
    expect(activeHref("/watch/news")).toBe("/watch");
  });

  it("keeps Learner mode calm while Advanced mode reveals every tool", () => {
    const learnerCount = MENU.reduce((n, g) => n + shownItems(g, false, "/").length, 0);
    const advancedCount = MENU.reduce((n, g) => n + shownItems(g, true, "/").length, 0);
    expect(learnerCount).toBeLessThan(advancedCount);
    expect(learnerCount).toBeLessThanOrEqual(12);
    // Visiting an advanced page while in Learner mode still highlights it in the menu.
    const refGroup = MENU.find((g) => g.id === "reference")!;
    expect(shownItems(refGroup, false, "/analysis").map((i) => i.href)).toEqual(["/analysis"]);
  });
});
