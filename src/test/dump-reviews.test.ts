// Prints every key moment of every analysed game, for checking explanations by eye.
// Run with: DUMP=1 npx vitest run src/test/dump-reviews.test.ts
import { it } from "vitest";

it.skipIf(!process.env.DUMP)("dump", async () => {
  const { createClient } = await import("@libsql/client");
  const { buildReview } = await import("@/lib/analysis/review");
  const client = createClient({ url: "file:./data/outpost.db" });
  const rows = await client.execute("select * from games where analysis_status = 'done' order by played_at desc");
  for (const r of rows.rows) {
    const analysis = JSON.parse(String(r.analysis));
    const review = buildReview({
      startFen: String(r.start_fen),
      moves: JSON.parse(String(r.moves)),
      positions: analysis.positions,
      playerColor: (r.player_color as "white" | "black") ?? null,
      bookPlies: (r.book_plies as number) ?? null,
      white: String(r.white),
      black: String(r.black),
      result: String(r.result),
      termination: (r.termination as string) ?? null,
    });
    console.log(`\n=== ${r.id} ${r.white} vs ${r.black} ${r.result}\n${review.story}\n${review.wentWell ?? ""}`);
    for (const m of review.moments) {
      const p = review.plies[m.ply];
      console.log(`  [${m.ply}] ${p.san} (${m.kind}, loss ${p.loss}) ${m.title}\n      ${m.explanation}\n      ${m.better}\n      motifs: ${m.motifs.map((x) => x.kind).join(",")} | fen ${p.fenBefore}`);
    }
  }
  client.close();
}, 60_000);
