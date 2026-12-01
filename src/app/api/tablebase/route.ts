import { connection, type NextRequest, NextResponse } from "next/server";
import { validateFen } from "@/lib/chess/position";
import { fromAnotherSite } from "@/server/same-origin";
import { localTablebase, remoteTablebase, setTablebaseSettings, tablebaseStatus } from "@/server/tablebase";

const USER_AGENT = "Bastion/1.0 (+https://github.com/kr40/bastion)";
const cache = new Map<string, unknown>();

/**
 * GET ?status=1 → which tablebase files are on this computer and configured paths
 * GET ?fen=     → the tablebase's verdict for a position with seven pieces or fewer:
 *                 local Syzygy first, optional remote tablebase second, Lichess online last.
 */
export async function GET(request: NextRequest) {
  await connection();
  if (request.nextUrl.searchParams.has("status")) return NextResponse.json(await tablebaseStatus());
  const raw = request.nextUrl.searchParams.get("fen") ?? "";
  const v = validateFen(raw);
  if ("error" in v) return NextResponse.json({ error: v.error }, { status: 400 });
  const pieces = v.fen.split(" ")[0].replace(/[^a-zA-Z]/g, "").length;
  if (pieces > 7) return NextResponse.json({ error: "The tablebase covers positions with seven pieces or fewer." }, { status: 400 });
  const key = v.fen.split(" ").slice(0, 4).join(" ");
  if (cache.has(key)) return NextResponse.json(cache.get(key));

  const local = await localTablebase(v.fen);
  if (local) {
    if (cache.size > 2000) cache.clear();
    cache.set(key, local);
    return NextResponse.json(local);
  }

  const remote = await remoteTablebase(v.fen);
  if (remote) {
    if (cache.size > 2000) cache.clear();
    cache.set(key, remote);
    return NextResponse.json(remote);
  }

  try {
    const res = await fetch(`https://tablebase.lichess.ovh/standard?fen=${encodeURIComponent(v.fen)}`, {
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    });
    if (!res.ok) return NextResponse.json({ error: res.status === 429 ? "The tablebase is busy. Try again in a minute." : "The tablebase didn't answer." }, { status: 502 });
    const data = (await res.json()) as {
      category: string;
      dtz: number | null;
      dtm: number | null;
      checkmate: boolean;
      stalemate: boolean;
      moves: { uci: string; san: string; category: string; dtz: number | null; dtm: number | null; zeroing: boolean }[];
    };
    const out = {
      category: data.category,
      dtz: data.dtz,
      dtm: data.dtm,
      moves: data.moves.slice(0, 40).map((m) => ({ uci: m.uci, san: m.san, category: m.category, dtz: m.dtz, dtm: m.dtm, zeroing: m.zeroing })),
      source: "online" as const,
    };
    if (cache.size > 2000) cache.clear();
    cache.set(key, out);
    return NextResponse.json(out);
  } catch {
    return NextResponse.json({ error: "Couldn't reach the tablebase. Check your internet connection." }, { status: 502 });
  }
}

/** POST { dir?, remoteUrl? } updates the local Syzygy folder and/or optional remote tablebase server. */
export async function POST(request: NextRequest) {
  if (fromAnotherSite(request)) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!b) return NextResponse.json({ error: "Bad request" }, { status: 400 });
  const next: { dir?: string; remoteUrl?: string } = {};
  if (typeof b.dir === "string") next.dir = b.dir;
  if (typeof b.remoteUrl === "string") next.remoteUrl = b.remoteUrl;
  try {
    const status = await setTablebaseSettings(next);
    cache.clear();
    return NextResponse.json(status);
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
