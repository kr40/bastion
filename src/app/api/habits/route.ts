import { connection, type NextRequest, NextResponse } from "next/server";
import { DEBRIEF_CAUSES, type DebriefCause } from "@/db/schema";
import { type CoordMode, calcLine, checkPositions, getDrills, getGate, mistakeSequences, movePairs, recordDrill, recordGateGame, saveDebrief, saveFirstLook, setGateEnabled } from "@/server/habits";
import { fromAnotherSite } from "@/server/same-origin";

const COORD_MODES: CoordMode[] = ["find-white", "find-black", "name-white", "name-black"];
const int = (v: unknown, min: number, max: number) => (typeof v === "number" && Number.isFinite(v) ? Math.max(min, Math.min(max, Math.round(v))) : null);

/**
 * GET              → the safety gate and the drill scores
 * GET ?calc=<n>    → a line of n moves to follow in your head (&avoid=id,id)
 * GET ?checks=<n>  → positions for the checks-and-captures drill
 * GET ?spot=<n>    → sequences of five moves from your games, one of them a mistake
 * GET ?pairs=<n>   → positions from your games with two moves to choose between
 */
export async function GET(request: NextRequest) {
  await connection();
  const q = request.nextUrl.searchParams;
  if (q.has("calc")) {
    const line = await calcLine(Number(q.get("calc")) || 2);
    return line ? NextResponse.json(line) : NextResponse.json({ error: "No puzzles to build a line from. Import the puzzle collection first." }, { status: 404 });
  }
  if (q.has("spot")) return NextResponse.json(await mistakeSequences(Math.min(20, Number(q.get("spot")) || 8)));
  if (q.has("pairs")) return NextResponse.json(await movePairs(Math.min(20, Number(q.get("pairs")) || 10)));
  if (q.has("checks")) return NextResponse.json(await checkPositions(Math.min(20, Number(q.get("checks")) || 10)));
  return NextResponse.json({ gate: await getGate(), drills: await getDrills() });
}

/**
 * { action: "gate", enabled }                      switches the safety gate
 * { action: "gateGame", moves, hung, warned }      records a finished practice game
 * { action: "drill", kind, ... }                   records a drill session
 * { action: "debrief", gameId, cause, note?, ply } answers (or skips) the debrief after a loss
 * { action: "firstLook", gameId, plan, turn, worst } keeps your own reading of a game
 */
export async function POST(request: NextRequest) {
  if (fromAnotherSite(request)) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!b) return NextResponse.json({ error: "Bad request" }, { status: 400 });
  switch (b.action) {
    case "gate":
      if (typeof b.enabled !== "boolean") break;
      return NextResponse.json(await setGateEnabled(b.enabled));
    case "gateGame": {
      const moves = int(b.moves, 0, 1000);
      const hung = int(b.hung, 0, 1000);
      const warned = int(b.warned, 0, 1000);
      if (moves === null || hung === null || warned === null) break;
      return NextResponse.json(await recordGateGame({ moves, hung, warned }));
    }
    case "drill": {
      if (b.kind === "blunderCheck") {
        const positions = int(b.positions, 1, 100);
        const perfect = int(b.perfect, 0, 100);
        const found = int(b.found, 0, 10_000);
        const total = int(b.total, 0, 10_000);
        if (positions === null || perfect === null || found === null || total === null) break;
        return NextResponse.json(await recordDrill({ kind: "blunderCheck", positions, perfect, found, total }));
      }
      if (b.kind === "calculation") {
        const right = int(b.right, 0, 1000);
        const asked = int(b.asked, 1, 1000);
        const longest = int(b.longest, 0, 20);
        if (right === null || asked === null || longest === null) break;
        return NextResponse.json(await recordDrill({ kind: "calculation", right, asked, longest }));
      }
      if (b.kind === "spotMistake" || b.kind === "twoMoves") {
        const right = int(b.right, 0, 1000);
        const asked = int(b.asked, 1, 1000);
        if (right === null || asked === null) break;
        return NextResponse.json(await recordDrill({ kind: b.kind, right, asked }));
      }
      if (b.kind === "coords" && COORD_MODES.includes(b.mode as CoordMode)) {
        const score = int(b.score, 0, 500);
        if (score === null) break;
        return NextResponse.json(await recordDrill({ kind: "coords", mode: b.mode as CoordMode, score }));
      }
      break;
    }
    case "firstLook": {
      const turn = int(b.turn, 0, 2000);
      const worst = int(b.worst, 0, 2000);
      if (typeof b.gameId !== "string" || !/^[a-z]+-[A-Za-z0-9_-]{4,40}$/.test(b.gameId) || turn === null || worst === null) break;
      return NextResponse.json(await saveFirstLook(b.gameId, { plan: typeof b.plan === "string" ? b.plan : "", turn, worst }));
    }
    case "debrief": {
      const ply = int(b.ply, 0, 2000);
      const cause = b.cause === "skipped" || DEBRIEF_CAUSES.includes(b.cause as DebriefCause) ? (b.cause as DebriefCause | "skipped") : null;
      if (typeof b.gameId !== "string" || !/^[a-z]+-[A-Za-z0-9_-]{4,40}$/.test(b.gameId) || ply === null || !cause) break;
      return NextResponse.json(await saveDebrief(b.gameId, { cause, ply, note: typeof b.note === "string" ? b.note : undefined }));
    }
  }
  return NextResponse.json({ error: "Bad request" }, { status: 400 });
}
