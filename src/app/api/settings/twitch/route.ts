import { connection, type NextRequest, NextResponse } from "next/server";
import { fromAnotherSite } from "@/server/same-origin";
import { saveTwitch, twitchSaved } from "@/server/twitch";

/** The keys of your Twitch application, for Chess TV. They are never sent back: GET only says whether they are saved. */
export async function GET() {
  await connection();
  return NextResponse.json({ saved: await twitchSaved() });
}

/** PUT { clientId, secret }: checks them with Twitch and stores them; both empty removes them. */
export async function PUT(request: NextRequest) {
  if (fromAnotherSite(request)) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const b = (await request.json().catch(() => null)) as { clientId?: unknown; secret?: unknown } | null;
  const clientId = typeof b?.clientId === "string" ? b.clientId.trim() : "";
  const secret = typeof b?.secret === "string" ? b.secret.trim() : "";
  const wrong = await saveTwitch(clientId, secret);
  if (wrong) return NextResponse.json({ error: wrong }, { status: 400 });
  return NextResponse.json({ saved: !!clientId });
}
