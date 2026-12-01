import { type NextRequest, NextResponse } from "next/server";
import { validateFen } from "@/lib/chess/position";
import { addCoachCard } from "@/server/training";

/** { fen, uci } adds a position the user accepted from the coach to their reviews. */
export async function POST(request: NextRequest) {
  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const v = validateFen(typeof b?.fen === "string" ? b.fen : "");
  if ("error" in v || typeof b?.uci !== "string") return NextResponse.json({ error: "Bad request" }, { status: 400 });
  try {
    return NextResponse.json(await addCoachCard(v.fen, b.uci));
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
