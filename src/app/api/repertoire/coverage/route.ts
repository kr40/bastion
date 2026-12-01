import { connection, type NextRequest, NextResponse } from "next/server";
import { START_FEN, validateFen } from "@/lib/chess/position";
import { bandsFor } from "@/server/openings/explorer";
import { playerRating } from "@/server/profile";
import { coverage } from "@/server/repertoire";

/**
 * GET ?side=white|black[&root=FEN][&set=main][&minShare=0.05][&depth=10][&answers=5]
 * → how much of real play your repertoire covers, and the biggest gaps (the first few with answers to pick from).
 */
export async function GET(request: NextRequest) {
  await connection();
  const q = request.nextUrl.searchParams;
  const side = q.get("side");
  if (side !== "white" && side !== "black") return NextResponse.json({ error: "side must be white or black" }, { status: 400 });
  const rootParam = q.get("root");
  const root = rootParam ? validateFen(rootParam) : { fen: START_FEN };
  if ("error" in root) return NextResponse.json({ error: root.error }, { status: 400 });
  const rating = await playerRating();
  // Shallower lines for newer players (PLAN.md 6.2): 8 of your moves under 1000, more as you improve.
  const depth = Number(q.get("depth"));
  const maxOwnMoves = depth >= 2 && depth <= 20 ? Math.round(depth) : rating < 1000 ? 8 : rating < 1400 ? 10 : 12;
  const share = Number(q.get("minShare"));
  const minShare = share > 0 && share < 0.5 ? share : 0.05;
  const set = (q.get("set") ?? "main").trim().slice(0, 60) || "main";
  const answers = Math.min(8, Math.max(0, Math.round(Number(q.get("answers")) || 0)));
  return NextResponse.json(
    await coverage(side, { root: root.fen, maxOwnMoves, minShare, maxNodes: minShare < 0.03 ? 160 : 80, ratings: bandsFor(rating), set, answers }),
  );
}
