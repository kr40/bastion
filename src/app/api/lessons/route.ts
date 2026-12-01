import { connection, type NextRequest, NextResponse } from "next/server";
import { getProgress, recordCompletion } from "@/server/lessons";

export async function GET() {
  await connection();
  return NextResponse.json(await getProgress());
}

/** { slug, chapter, mistakes } marks a chapter finished. */
export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as { slug?: unknown; chapter?: unknown; mistakes?: unknown } | null;
  if (typeof body?.slug !== "string" || typeof body.chapter !== "string") return NextResponse.json({ error: "Bad request" }, { status: 400 });
  const mistakes = Math.max(0, Math.min(999, Math.floor(Number(body.mistakes) || 0)));
  try {
    await recordCompletion(body.slug, body.chapter, mistakes);
  } catch {
    return NextResponse.json({ error: "Unknown lesson" }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
