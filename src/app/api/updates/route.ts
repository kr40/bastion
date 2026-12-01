import { connection, type NextRequest, NextResponse } from "next/server";
import { fromAnotherSite } from "@/server/same-origin";
import { type AutoUpdateTarget, cancelServiceUpdate, getServiceUpdateJob, startServiceUpdate } from "@/server/service-updater";
import { checkAllUpdates } from "@/server/updates";

const TARGETS = new Set<AutoUpdateTarget>(["stockfish", "maia3", "lichess-puzzles", "all"]);

/** GET /api/updates[?force=1] — Checks Bastion, Stockfish, Lumbra's Gigabase, Maia-3, and Lichess puzzles for newer releases plus live auto-update job status. */
export async function GET(request: NextRequest) {
  await connection();
  try {
    const force = request.nextUrl.searchParams.get("force") === "1";
    const report = await checkAllUpdates({ force });
    return NextResponse.json({ ...report, job: getServiceUpdateJob() });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}

/**
 * POST /api/updates
 *  - { action: "update", target: "stockfish" | "maia3" | "lichess-puzzles" | "all" }
 *  - { action: "cancel" }
 */
export async function POST(request: NextRequest) {
  if (fromAnotherSite(request)) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ error: "Bad request" }, { status: 400 });

  try {
    if (body.action === "cancel") {
      cancelServiceUpdate();
      return NextResponse.json({ ok: true, job: getServiceUpdateJob() });
    }
    if (body.action === "update" && typeof body.target === "string" && TARGETS.has(body.target as AutoUpdateTarget)) {
      const job = await startServiceUpdate(body.target as AutoUpdateTarget);
      return NextResponse.json({ ok: true, job });
    }
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
