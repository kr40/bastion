import { type NextRequest, NextResponse } from "next/server";
import { validateFen } from "@/lib/chess/position";
import { explainMove } from "@/server/coach/explain";

/** { fen, move } → a coach explanation of that move, or 204 when there's no key or it can't be verified. */
export async function POST(request: NextRequest) {
  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const v = validateFen(typeof b?.fen === "string" ? b.fen : "");
  const move = typeof b?.move === "string" ? b.move.slice(0, 12) : "";
  if ("error" in v || !move) return NextResponse.json({ error: "Bad request" }, { status: 400 });
  const r = await explainMove(v.fen, move);
  if (!r) return new NextResponse(null, { status: 204 });
  return NextResponse.json(r);
}
