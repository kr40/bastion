import { connection, type NextRequest, NextResponse } from "next/server";
import { listCommonMistakes, scanStatus, startScan } from "@/server/common-mistakes";
import { fromAnotherSite } from "@/server/same-origin";

/** GET ?side=white|black → the common mistakes found against that side's repertoire, and the scan's progress. */
export async function GET(request: NextRequest) {
  await connection();
  const side = request.nextUrl.searchParams.get("side");
  if (side !== "white" && side !== "black") return NextResponse.json({ error: "side must be white or black" }, { status: 400 });
  return NextResponse.json({ status: scanStatus(), items: await listCommonMistakes(side) });
}

/** { side } → starts looking for common mistakes against that side's repertoire, in the background. */
export async function POST(request: NextRequest) {
  if (fromAnotherSite(request)) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const b = (await request.json().catch(() => null)) as { side?: unknown } | null;
  if (b?.side !== "white" && b?.side !== "black") return NextResponse.json({ error: "side must be white or black" }, { status: 400 });
  const started = startScan(b.side);
  return NextResponse.json({ started, status: scanStatus() });
}
