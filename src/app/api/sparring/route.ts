import { connection, type NextRequest, NextResponse } from "next/server";
import { fromLessons, fromYourGames, library, metGoal, recordResult, removePosition, savePosition } from "@/server/sparring";
import { fromAnotherSite } from "@/server/same-origin";

const goalOf = (v: unknown) => (v === "win" || v === "draw" || v === "good" ? v : null);
const sideOf = (v: unknown) => (v === "white" || v === "black" ? v : null);

/** GET → Win it and Save it from your games, the lessons' positions, and your saved ones, each with your record. */
export async function GET() {
  await connection();
  const [games, lessons, saved] = await Promise.all([fromYourGames(), fromLessons(), library()]);
  return NextResponse.json({ ...games, lessons, saved });
}

/**
 * { action: "result", source, fen, side, goal, title, result } records one try (the goal met or not is worked out from the result).
 * { action: "save", fen, side, goal, title, source? } puts a position in your library; { action: "remove", source } takes it out.
 */
export async function POST(request: NextRequest) {
  if (fromAnotherSite(request)) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const goal = goalOf(b?.goal);
  const side = sideOf(b?.side);
  try {
    if (b?.action === "result" && typeof b.source === "string" && typeof b.fen === "string" && goal && side && typeof b.result === "string") {
      await recordResult({ source: b.source.slice(0, 120), fen: b.fen, side, goal, title: String(b.title ?? "Sparring position"), success: metGoal(goal, side, b.result), result: b.result });
      return NextResponse.json({ ok: true });
    }
    if (b?.action === "save" && typeof b.fen === "string" && goal && side) {
      return NextResponse.json({ source: await savePosition({ fen: b.fen, side, goal, title: String(b.title ?? "Saved position"), source: typeof b.source === "string" ? b.source.slice(0, 120) : undefined }) });
    }
    if (b?.action === "remove" && typeof b.source === "string") {
      await removePosition(b.source);
      return NextResponse.json({ ok: true });
    }
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
  return NextResponse.json({ error: "Bad request" }, { status: 400 });
}
