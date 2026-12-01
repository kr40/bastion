import { connection, type NextRequest, NextResponse } from "next/server";
import type { GameTree } from "@/lib/chess/tree";
import { deleteAnalysis, getAnalysis, saveAnalysis, validKey } from "@/server/userdb";

/** GET ?key=  your saved analysis of a game, or null */
export async function GET(request: NextRequest) {
  await connection();
  const key = request.nextUrl.searchParams.get("key") ?? "";
  if (!validKey(key)) return NextResponse.json({ error: "Bad key" }, { status: 400 });
  return NextResponse.json({ tree: await getAnalysis(key) });
}

const looksLikeTree = (t: unknown): t is GameTree => !!t && typeof t === "object" && typeof (t as GameTree).startFen === "string" && typeof (t as GameTree).nodes === "object";

/** PUT { key, tree }  saves it; DELETE ?key=  goes back to the game as it was */
export async function PUT(request: NextRequest) {
  const b = (await request.json().catch(() => null)) as { key?: string; tree?: unknown } | null;
  if (!b?.key || !validKey(b.key) || !looksLikeTree(b.tree)) return NextResponse.json({ error: "Bad request" }, { status: 400 });
  if (JSON.stringify(b.tree).length > 2_000_000) return NextResponse.json({ error: "That analysis is too large to save." }, { status: 413 });
  await saveAnalysis(b.key, b.tree);
  return NextResponse.json({ ok: true });
}

export async function DELETE(request: NextRequest) {
  const key = request.nextUrl.searchParams.get("key") ?? "";
  if (!validKey(key)) return NextResponse.json({ error: "Bad key" }, { status: 400 });
  await deleteAnalysis(key);
  return NextResponse.json({ ok: true });
}
