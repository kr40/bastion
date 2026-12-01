import { type NextRequest, NextResponse } from "next/server";
import { recordTest, setCourseDone } from "@/server/path";
import { fromAnotherSite } from "@/server/same-origin";

/**
 * { action: "test", id, passed, last } records a try at a skill test (PLAN-3 phase 31).
 * { action: "course", id, done } ticks an outside course off the road to 2000 (PLAN-4 phase 33).
 */
export async function POST(request: NextRequest) {
  if (fromAnotherSite(request)) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (b?.action === "course" && typeof b.id === "string" && typeof b.done === "boolean") {
    try {
      return NextResponse.json({ done: await setCourseDone(b.id, b.done) });
    } catch (e) {
      return NextResponse.json({ error: (e as Error).message }, { status: 400 });
    }
  }
  if (!b || b.action !== "test" || typeof b.id !== "string" || typeof b.passed !== "boolean" || typeof b.last !== "string") return NextResponse.json({ error: "Bad request" }, { status: 400 });
  try {
    return NextResponse.json(await recordTest(b.id, b.passed, b.last));
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
