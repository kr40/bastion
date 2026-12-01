import { connection, type NextRequest, NextResponse } from "next/server";
import { endlessPuzzle, getBests, lookAlikes, nextPuzzle, puzzleNear, puzzleStats, recordAttempt, recordRun, reviewCounts } from "@/server/puzzles";
import { fromAnotherSite } from "@/server/same-origin";

/**
 * GET                    → the next puzzle (?theme=fork for one theme, ?opening=Vienna_Game for one opening); missed puzzles come back first, a few a day
 * GET ?stats=1           → your puzzle ratings, best streak and timed scores, and puzzles waiting for another try
 * GET ?like=game:<id>:<ply> → five puzzles like one of your mistakes
 * GET ?near=<rating>     → an unseen puzzle near a rating, for streak and timed runs
 * GET ?endless=1         → any unseen puzzle of the whole collection, near your rating
 */
export async function GET(request: NextRequest) {
  await connection();
  const q = request.nextUrl.searchParams;
  if (q.get("stats")) {
    const [stats, bests, reviews] = await Promise.all([puzzleStats(), getBests(), reviewCounts()]);
    return NextResponse.json({ ...stats, bests, reviews }, { headers: { "cache-control": "no-store" } });
  }
  const like = q.get("like");
  if (like) {
    const r = await lookAlikes(like);
    return r ? NextResponse.json(r) : NextResponse.json({ error: "No puzzles match that mistake." }, { status: 404 });
  }
  const near = q.get("near");
  const opening = q.get("opening");
  if (opening && !/^[A-Za-z0-9_'-]{2,120}$/.test(opening)) return NextResponse.json({ error: "That isn't an opening the puzzles know." }, { status: 400 });
  const p = q.get("endless") ? await endlessPuzzle() : near !== null ? await puzzleNear(Number(near) || 1200) : await nextPuzzle(q.get("theme") ?? undefined, opening ?? undefined);
  if (!p) return NextResponse.json({ error: opening ? "No unsolved puzzles left from that opening near your rating." : "No puzzles found. Run the puzzle import first." }, { status: 404 });
  return NextResponse.json(p);
}

/**
 * { id, solved, usedHint, tookMs, rated? } records one attempt (rated: false for streak and timed runs).
 * { run: "streak" | "timed3" | "timed5", score } records a finished run and says whether it's a new best.
 */
export async function POST(request: NextRequest) {
  if (fromAnotherSite(request)) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (b && (b.run === "streak" || b.run === "timed3" || b.run === "timed5")) {
    return NextResponse.json(await recordRun(b.run, Math.max(0, Math.min(10_000, Math.floor(Number(b.score) || 0)))));
  }
  if (!b || typeof b.id !== "string") return NextResponse.json({ error: "Bad request" }, { status: 400 });
  try {
    return NextResponse.json(
      await recordAttempt(
        b.id,
        {
          solved: b.solved === true,
          usedHint: b.usedHint === true,
          tookMs: Math.max(0, Math.min(3_600_000, Number(b.tookMs) || 0)),
        },
        { rated: b.rated !== false },
      ),
    );
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 404 });
  }
}
