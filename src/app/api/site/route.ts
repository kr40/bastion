import { connection, type NextRequest, NextResponse } from "next/server";
import { chesscomPlayer, setSiteDataEnabled, siteDataEnabled } from "@/server/chesscom";
import { fromAnotherSite } from "@/server/same-origin";

/**
 * GET              whether pictures, titles and ratings are read from Chess.com
 * GET ?player=NAME a Chess.com account's public picture, title and country (null when it has none, or the switch is off)
 */
export async function GET(request: NextRequest) {
  await connection();
  const name = request.nextUrl.searchParams.get("player");
  if (name) return NextResponse.json({ player: await chesscomPlayer(name).catch(() => null) });
  return NextResponse.json({ enabled: await siteDataEnabled() });
}

/** POST { enabled }: switches it on or off. */
export async function POST(request: NextRequest) {
  if (fromAnotherSite(request)) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const body = (await request.json().catch(() => null)) as { enabled?: unknown } | null;
  if (typeof body?.enabled !== "boolean") return NextResponse.json({ error: "Bad request" }, { status: 400 });
  await setSiteDataEnabled(body.enabled);
  return NextResponse.json({ enabled: body.enabled });
}
