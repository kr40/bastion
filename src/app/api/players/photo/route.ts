import { readFile } from "node:fs/promises";
import path from "node:path";
import { type NextRequest, NextResponse } from "next/server";
import { PHOTO_DIR } from "@/server/players";

const TYPES: Record<string, string> = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" };

/** A saved player photo, by its file name (letters, digits and dashes only). */
export async function GET(request: NextRequest) {
  const file = request.nextUrl.searchParams.get("file") ?? "";
  const m = /^[a-z0-9-]+\.(jpg|png|webp)$/.exec(file);
  if (!m) return NextResponse.json({ error: "Bad file" }, { status: 400 });
  try {
    const bytes = await readFile(path.join(PHOTO_DIR, file));
    return new NextResponse(new Uint8Array(bytes), { headers: { "content-type": TYPES[m[1]], "cache-control": "private, max-age=86400" } });
  } catch {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
}
