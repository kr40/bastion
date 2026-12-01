// Prints the habit numbers for a copy of your data, beside the raw games, for a hand count.
// Run with: HABITS_DB=file:./data/habits-copy.db npx vitest run src/test/habits-check.test.ts
import { it } from "vitest";

it.skipIf(!process.env.HABITS_DB)("habits on real data", async () => {
  process.env.DATABASE_URL = process.env.HABITS_DB;
  const { clockHabits, habitGames, positionsBeforeLosses, sessionsOf } = await import("@/server/habits");
  const list = (await habitGames()).sort((a, b) => a.playedAt - b.playedAt);
  for (const s of sessionsOf(list)) console.log(s.map((g) => `${new Date(g.playedAt).toISOString().slice(5, 16)} ${g.score}`).join(" | "));
  console.log(JSON.stringify(await clockHabits(), null, 1));
  const p = await positionsBeforeLosses();
  console.log(p.length, "positions before losses");
  console.log(p.slice(0, 3));
  const g = list.find((x) => x.spent);
  console.log(g?.id, g?.spent?.slice(0, 12), g?.at20, g?.lowest);
}, 120_000);
