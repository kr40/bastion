import { eq } from "drizzle-orm";
import { connection, type NextRequest, NextResponse } from "next/server";
import { db } from "@/db/client";
import { settings } from "@/db/schema";

/**
 * The player's personal Lichess token, used only for opening statistics at
 * their level. It is never sent back to the browser: GET only says whether
 * one is saved.
 */
export async function GET() {
  await connection();
  const row = await db.query.settings.findFirst({ where: eq(settings.key, "lichessToken") });
  return NextResponse.json({ saved: typeof row?.value === "string" && row.value.length > 10 });
}

export async function PUT(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as { token?: unknown } | null;
  const token = typeof body?.token === "string" ? body.token.trim() : "";
  if (token === "") {
    await db.delete(settings).where(eq(settings.key, "lichessToken"));
    return NextResponse.json({ saved: false });
  }
  if (!/^lip_[A-Za-z0-9]{10,60}$/.test(token)) {
    return NextResponse.json({ error: "Lichess tokens start with lip_ followed by letters and numbers." }, { status: 400 });
  }
  // Check it works before saving, with one tiny explorer request.
  try {
    const res = await fetch(
      "https://explorer.lichess.ovh/lichess?fen=rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR%20w%20KQkq%20-%200%201&moves=1&topGames=0&recentGames=0",
      { headers: { Authorization: `Bearer ${token}`, "User-Agent": "Bastion/1.0 (+https://github.com/kr40/bastion)" }, signal: AbortSignal.timeout(10_000) },
    );
    if (res.status === 401) return NextResponse.json({ error: "Lichess didn't accept that token." }, { status: 400 });
  } catch {
    // Explorer unreachable: save anyway, it will be used when it's back.
  }
  const row = { key: "lichessToken", value: token, updatedAt: new Date() };
  await db.insert(settings).values(row).onConflictDoUpdate({ target: settings.key, set: row });
  return NextResponse.json({ saved: true });
}
