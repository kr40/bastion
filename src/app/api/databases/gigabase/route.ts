import { connection, type NextRequest, NextResponse } from "next/server";
import type { GigabaseKind } from "@/lib/updates/gigabase-parse";
import {
  cancelGigabaseUpdate,
  dismissGigabaseCleanup,
  getGigabaseStatus,
  markGigabaseCurrent,
  resolveGigabaseCleanup,
  startGigabaseUpdate,
} from "@/server/gigabase";
import { fromAnotherSite } from "@/server/same-origin";

const isKind = (v: unknown): v is GigabaseKind => v === "otb" || v === "online";

/** GET /api/databases/gigabase[?force=1] — Latest Lumbra's Gigabase release status, local downloads, job progress, and pending cleanups. */
export async function GET(request: NextRequest) {
  await connection();
  try {
    const force = request.nextUrl.searchParams.get("force") === "1";
    return NextResponse.json(await getGigabaseStatus({ force }));
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}

/**
 * POST /api/databases/gigabase
 *  - { action: "start", kind, filePath, version?, sourceWasUploaded? }
 *  - { action: "cancel" }
 *  - { action: "resolve-cleanup", id, deleteOldDb, deleteFiles }
 *  - { action: "dismiss-cleanup", id }
 *  - { action: "mark-current", kind, version? }
 */
export async function POST(request: NextRequest) {
  if (fromAnotherSite(request)) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ error: "Bad request" }, { status: 400 });

  try {
    switch (body.action) {
      case "start": {
        if (!isKind(body.kind) || typeof body.filePath !== "string" || !body.filePath.trim()) {
          return NextResponse.json({ error: "Select a database type (OTB or Online) and file path." }, { status: 400 });
        }
        const job = await startGigabaseUpdate({
          kind: body.kind,
          filePath: body.filePath,
          version: typeof body.version === "string" ? body.version : undefined,
          sourceWasUploaded: body.sourceWasUploaded === true,
        });
        return NextResponse.json({ ok: true, job });
      }
      case "cancel":
        await cancelGigabaseUpdate();
        return NextResponse.json({ ok: true });
      case "resolve-cleanup": {
        if (typeof body.id !== "string" || !body.id) {
          return NextResponse.json({ error: "Missing cleanup id." }, { status: 400 });
        }
        const result = await resolveGigabaseCleanup({
          id: body.id,
          deleteOldDb: body.deleteOldDb === true,
          deleteFiles: body.deleteFiles === true,
        });
        return NextResponse.json({ ok: true, ...result });
      }
      case "dismiss-cleanup": {
        if (typeof body.id !== "string" || !body.id) {
          return NextResponse.json({ error: "Missing cleanup id." }, { status: 400 });
        }
        await dismissGigabaseCleanup(body.id);
        return NextResponse.json({ ok: true });
      }
      case "mark-current": {
        if (!isKind(body.kind)) return NextResponse.json({ error: "Invalid database type." }, { status: 400 });
        await markGigabaseCurrent(body.kind, typeof body.version === "string" ? body.version : undefined);
        return NextResponse.json({ ok: true });
      }
    }
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
