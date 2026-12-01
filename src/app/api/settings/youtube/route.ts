import { connection, type NextRequest, NextResponse } from "next/server";
import { fromAnotherSite } from "@/server/same-origin";
import { saveYoutubeKey, youtubeSaved } from "@/server/youtube";

/** Your YouTube API key, for the Videos page. It is never sent back: GET only says whether one is saved. */
export async function GET() {
  await connection();
  return NextResponse.json({ saved: await youtubeSaved() });
}

/** PUT { key }: checks it with one small request and stores it; empty removes it. */
export async function PUT(request: NextRequest) {
  if (fromAnotherSite(request)) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const b = (await request.json().catch(() => null)) as { key?: unknown } | null;
  const key = typeof b?.key === "string" ? b.key.trim() : "";
  const wrong = await saveYoutubeKey(key);
  if (wrong) return NextResponse.json({ error: wrong }, { status: 400 });
  return NextResponse.json({ saved: !!key });
}
