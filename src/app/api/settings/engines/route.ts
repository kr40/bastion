import { eq } from "drizzle-orm";
import { type NextRequest, NextResponse } from "next/server";
import { db } from "@/db/client";
import { settings } from "@/db/schema";
import { DEFAULT_ENGINE_SETTINGS, validateEngineSettings, type EngineSettings } from "@/lib/engine/config";
import { fromAnotherSite } from "@/server/same-origin";

const KEY = "engines";

/**
 * Engine choices for this device's user. Tokens are returned because the
 * browser connects to engine servers directly; this app has no login, so it
 * should only be reachable by you (localhost or your own tailnet).
 */
export async function GET() {
  const row = await db.query.settings.findFirst({ where: eq(settings.key, KEY) });
  const parsed = row ? validateEngineSettings(row.value) : null;
  return NextResponse.json(parsed?.ok ? parsed.value : DEFAULT_ENGINE_SETTINGS);
}

export async function PUT(request: NextRequest) {
  // Local engines are programs this app runs, so only Bastion's own pages may change them.
  if (fromAnotherSite(request)) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const body = await request.json().catch(() => null);
  const result = validateEngineSettings(body);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
  const value: EngineSettings = result.value;
  const row = { key: KEY, value, updatedAt: new Date() };
  await db.insert(settings).values(row).onConflictDoUpdate({ target: settings.key, set: row });
  return NextResponse.json(value);
}
