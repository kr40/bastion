import { type NextRequest, NextResponse } from "next/server";
import { markViewed } from "@/server/follow-up";
import { fromAnotherSite } from "@/server/same-origin";

/** { ids: string[] } marks those games as seen; { all: true } clears the inbox on Today. */
export async function POST(request: NextRequest) {
  if (fromAnotherSite(request)) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const body = (await request.json().catch(() => null)) as { ids?: unknown; all?: unknown } | null;
  if (body?.all === true) return NextResponse.json({ marked: await markViewed() });
  const ids = Array.isArray(body?.ids) ? body.ids.filter((x): x is string => typeof x === "string").slice(0, 200) : [];
  if (ids.length === 0) return NextResponse.json({ error: "No games given." }, { status: 400 });
  return NextResponse.json({ marked: await markViewed(ids) });
}
