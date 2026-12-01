import os from "node:os";
import { eq } from "drizzle-orm";
import { connection, type NextRequest, NextResponse } from "next/server";
import { db } from "@/db/client";
import { settings } from "@/db/schema";
import { validateEngineSettings } from "@/lib/engine/config";
import { ensureLocalBridge, findEngines, probeEngine, stopLocalBridge } from "@/server/local-engines";
import { fromAnotherSite } from "@/server/same-origin";

/** GET ?find=1 → engine programs found on this computer. */
export async function GET(request: NextRequest) {
  await connection();
  if (fromAnotherSite(request)) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  if (request.nextUrl.searchParams.get("find")) return NextResponse.json({ paths: findEngines() });
  return NextResponse.json({ error: "Bad request" }, { status: 400 });
}

/**
 * { action: "test", path } starts the program once and reports its UCI name.
 * { action: "start", id } starts a saved local engine behind a bridge and returns its address and token.
 * { action: "stop", id } stops it.
 */
export async function POST(request: NextRequest) {
  if (fromAnotherSite(request)) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ error: "Bad request" }, { status: 400 });
  try {
    if (body.action === "test" && typeof body.path === "string") {
      return NextResponse.json(await probeEngine(body.path.trim().replace(/^"(.*)"$/, "$1")));
    }
    if ((body.action === "start" || body.action === "stop") && typeof body.id === "string") {
      if (body.action === "stop") {
        await stopLocalBridge(body.id);
        return NextResponse.json({ ok: true });
      }
      // Only engines saved in Settings can be started, never a path sent with the request.
      const row = await db.query.settings.findFirst({ where: eq(settings.key, "engines") });
      const parsed = row ? validateEngineSettings(row.value) : null;
      const engine = parsed?.ok ? parsed.value.locals.find((l) => l.id === body.id) : undefined;
      if (!engine) return NextResponse.json({ error: "That engine isn't in your settings." }, { status: 404 });
      const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? "localhost";
      const secure = (request.headers.get("x-forwarded-proto") ?? "").split(",")[0].trim() === "https";
      return NextResponse.json({ ...(await ensureLocalBridge(engine, host, { secure })), host: os.hostname() });
    }
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
