import { connection, type NextRequest, NextResponse } from "next/server";
import { getRegion, setRegion } from "@/server/region";
import { fromAnotherSite } from "@/server/same-origin";

/** GET: your country and time zone, or null. */
export async function GET() {
  await connection();
  return NextResponse.json(await getRegion());
}

/** POST { country, timeZone, clock }: stores them; days are counted in that time zone, and times written in that clock, from then on. */
export async function POST(request: NextRequest) {
  if (fromAnotherSite(request)) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const body = (await request.json().catch(() => null)) as { country?: unknown; timeZone?: unknown; clock?: unknown } | null;
  if (!body) return NextResponse.json({ error: "Bad request" }, { status: 400 });
  return NextResponse.json(await setRegion(body));
}
