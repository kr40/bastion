import { createWriteStream, renameSync, rmSync, statSync } from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream as NodeReadableStream } from "node:stream/web";
import { type NextRequest, NextResponse } from "next/server";
import { downloadsDir } from "@/server/gigabase";
import { fromAnotherSite } from "@/server/same-origin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/databases/gigabase/upload?filename=...
 * Streams a multi-GB .7z, .zip, or .pgn archive directly to data/refdb/.downloads/
 * without buffering it in memory.
 */
export async function POST(request: NextRequest) {
  if (fromAnotherSite(request)) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  if (!request.body) return NextResponse.json({ error: "No file data received." }, { status: 400 });

  const rawName = request.nextUrl.searchParams.get("filename") ?? "gigabase.7z";
  const base = path.basename(rawName).replace(/[^a-zA-Z0-9._-]+/g, "_");
  const ext = path.extname(base).toLowerCase();
  if (![".7z", ".zip", ".pgn"].includes(ext)) {
    return NextResponse.json({ error: "Upload a .7z, .zip, or .pgn file." }, { status: 400 });
  }

  const dir = downloadsDir();
  const stem = base.slice(0, -ext.length).slice(0, 80) || "gigabase";
  const finalName = `${stem}-${Date.now().toString(36)}${ext}`;
  const finalPath = path.join(dir, finalName);
  const partPath = `${finalPath}.part`;

  try {
    const nodeStream = Readable.fromWeb(request.body as unknown as NodeReadableStream<Uint8Array>);
    await pipeline(nodeStream, createWriteStream(partPath));
    renameSync(partPath, finalPath);
    const bytes = statSync(finalPath).size;
    if (bytes === 0) {
      rmSync(finalPath, { force: true });
      return NextResponse.json({ error: "Uploaded file was empty." }, { status: 400 });
    }
    return NextResponse.json({ ok: true, path: finalPath, bytes });
  } catch (e) {
    try {
      rmSync(partPath, { force: true });
    } catch {}
    return NextResponse.json({ error: `Upload failed: ${(e as Error).message}` }, { status: 500 });
  }
}
