import { connection, type NextRequest, NextResponse } from "next/server";
import { ImportError } from "@/server/import/types";
import { fromAnotherSite } from "@/server/same-origin";
import { setSyncEnabled, setSyncInterval, syncNow, syncStatus } from "@/server/sync";

/** GET → whether automatic fetching is on, its interval, when it last ran, and whether a fetch is due. */
export async function GET() {
  await connection();
  return NextResponse.json(await syncStatus());
}

/**
 * { action: "run" }                       fetches new games from all connected accounts now
 * { action: "enable" | "disable" }        turns scheduled background fetching on or off
 * { action: "interval", minutes: number } changes the automatic fetch interval
 */
export async function POST(request: NextRequest) {
  if (fromAnotherSite(request)) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const body = (await request.json().catch(() => null)) as { action?: unknown; minutes?: unknown } | null;
  try {
    if (body?.action === "enable" || body?.action === "disable") {
      await setSyncEnabled(body.action === "enable");
      return NextResponse.json(await syncStatus());
    }
    if (body?.action === "interval") {
      await setSyncInterval(Number(body.minutes));
      return NextResponse.json(await syncStatus());
    }
    if (body?.action === "run") {
      const last = await syncNow();
      return NextResponse.json({ ...(await syncStatus()), last });
    }
    return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  } catch (e) {
    if (e instanceof ImportError) return NextResponse.json({ error: e.message }, { status: e.status });
    return NextResponse.json({ error: "Sync request failed." }, { status: 500 });
  }
}
