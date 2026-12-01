import { type NextRequest, NextResponse } from "next/server";
import { fromAnotherSite } from "@/server/same-origin";
import { addSeries, follow, removeSeries, unfollow } from "@/server/youtube";

/**
 * POST { follow: "@handle, address or name" }   follows a channel
 * POST { unfollow: "channel id" }
 * POST { series: "playlist address, or words to look for" }   adds a series
 * POST { removeSeries: "playlist id" }
 */
export async function POST(request: NextRequest) {
  if (fromAnotherSite(request)) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (typeof b?.follow === "string") {
    const r = await follow(b.follow);
    return "error" in r ? NextResponse.json(r, { status: 400 }) : NextResponse.json(r);
  }
  if (typeof b?.series === "string") {
    const r = await addSeries(b.series);
    return "error" in r ? NextResponse.json(r, { status: 400 }) : NextResponse.json(r);
  }
  if (typeof b?.unfollow === "string") {
    await unfollow(b.unfollow);
    return NextResponse.json({ ok: true });
  }
  if (typeof b?.removeSeries === "string") {
    await removeSeries(b.removeSeries);
    return NextResponse.json({ ok: true });
  }
  return NextResponse.json({ error: "Bad request" }, { status: 400 });
}
