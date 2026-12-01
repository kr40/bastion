import { type NextRequest, NextResponse } from "next/server";
import { fromAnotherSite } from "@/server/same-origin";
import { gradeLine } from "@/server/watch-grade";

/**
 * POST { sans: ["e4", "e5", ...] }   the sign of each move of a game from the usual starting position
 * (book, best, mistake, blunder...) and White's winning chances after it, worked out on this computer
 * a few moves at a time: ask again until `kinds` is as long as `total`. Nothing is stored and nothing
 * leaves the computer. This is the quick look every game screen shows before the full review.
 */
export async function POST(request: NextRequest) {
  if (fromAnotherSite(request)) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const b = (await request.json().catch(() => null)) as { sans?: unknown } | null;
  const sans = Array.isArray(b?.sans) ? b.sans.filter((x): x is string => typeof x === "string" && x.length <= 10).slice(0, 400) : null;
  if (!sans || sans.length === 0) return NextResponse.json({ error: "Bad request" }, { status: 400 });
  return NextResponse.json((await gradeLine(sans)) ?? { kinds: [], whiteWin: [], total: sans.length });
}
