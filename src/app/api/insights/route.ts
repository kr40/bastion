import { connection, type NextRequest, NextResponse } from "next/server";
import { buildInsights, buildProgress, setStyleOverride } from "@/server/insights";

/** GET → your insights; GET ?progress=1 → progress over time. */
export async function GET(request: NextRequest) {
  await connection();
  if (request.nextUrl.searchParams.get("progress")) return NextResponse.json(await buildProgress());
  return NextResponse.json(await buildInsights());
}

/** { style: "attacking" | "solid" | "balanced" | null } overrides the measured style. */
export async function PUT(request: NextRequest) {
  const b = (await request.json().catch(() => null)) as { style?: unknown } | null;
  const s = b?.style;
  if (s !== null && s !== "attacking" && s !== "solid" && s !== "balanced") return NextResponse.json({ error: "Bad style" }, { status: 400 });
  await setStyleOverride(s);
  return NextResponse.json({ ok: true });
}
