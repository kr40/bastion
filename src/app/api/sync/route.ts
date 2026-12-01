import { connection, type NextRequest, NextResponse } from "next/server";
import { fromAnotherSite } from "@/server/same-origin";
import { setSyncEnabled, syncNow, syncStatus } from "@/server/sync";

/** GET → whether new games are fetched on open, when they last were, and whether a fetch is due. */
export async function GET() {
  await connection();
  return NextResponse.json(await syncStatus());
}

/**
 * { action: "run" }                     fetches new games from your saved accounts now
 * { action: "enable" | "disable" }      turns fetching on open on or off (answers the first-time question)
 */
export async function POST(request: NextRequest) {
  if (fromAnotherSite(request)) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const body = (await request.json().catch(() => null)) as { action?: unknown } | null;
  if (body?.action === "enable" || body?.action === "disable") {
    await setSyncEnabled(body.action === "enable");
    return NextResponse.json(await syncStatus());
  }
  if (body?.action === "run") {
    const last = await syncNow();
    return NextResponse.json({ ...(await syncStatus()), last });
  }
  return NextResponse.json({ error: "Unknown action." }, { status: 400 });
}
