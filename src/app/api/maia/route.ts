import { connection, type NextRequest, NextResponse } from "next/server";
import { validateFen } from "@/lib/chess/position";
import { MAIA_MODELS, type MaiaModel, getMaiaSettings, maiaAvailable, maiaPredict, normalizeRemoteUrl, publicMaiaSettings, setMaiaSettings } from "@/server/maia";
import { playerRating } from "@/server/profile";
import { fromAnotherSite } from "@/server/same-origin";

/**
 * GET                        → Maia's settings and whether it's available (token omitted)
 * GET ?fen=&moves=&elo=&top= → what players at that rating play here (moves = the game so far from fen, comma-separated)
 */
export async function GET(request: NextRequest) {
  await connection();
  const q = request.nextUrl.searchParams;
  const fen = q.get("fen");
  if (fen === null) {
    const s = await getMaiaSettings();
    return NextResponse.json({ ...publicMaiaSettings(s), available: await maiaAvailable() });
  }
  const v = validateFen(fen);
  if ("error" in v) return NextResponse.json({ error: v.error }, { status: 400 });
  const moves = (q.get("moves") ?? "").split(",").filter((m) => /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(m));
  const elo = Math.max(400, Math.min(2800, Number(q.get("elo")) || (await playerRating())));
  try {
    const t = performance.now();
    const r = await maiaPredict({ fen: v.fen, moves, elo, top: Math.min(20, Math.max(1, Number(q.get("top")) || 8)) });
    return NextResponse.json({ ...r, elo, ms: Math.round(performance.now() - t) });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 503 });
  }
}

/** { enabled?, python?, model?, remoteUrl?, remoteToken? } changes Maia's settings (and restarts local Maia). */
export async function POST(request: NextRequest) {
  if (fromAnotherSite(request)) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!b) return NextResponse.json({ error: "Bad request" }, { status: 400 });
  const next: Parameters<typeof setMaiaSettings>[0] = {};
  if (typeof b.enabled === "boolean") next.enabled = b.enabled;
  if (typeof b.python === "string") {
    const p = b.python.trim();
    const ok = process.platform === "win32" ? p.toLowerCase().endsWith(".exe") : p.startsWith("/") && /python(\d+(\.\d+)*)?$/i.test(p.split("/").pop() ?? "");
    if (ok) next.python = p;
  }
  if (typeof b.model === "string" && MAIA_MODELS.includes(b.model as MaiaModel)) next.model = b.model as MaiaModel;
  if (typeof b.remoteUrl === "string") {
    const norm = normalizeRemoteUrl(b.remoteUrl);
    if (norm === null) return NextResponse.json({ error: "Give an http:// or https:// address, or leave it blank." }, { status: 400 });
    next.remoteUrl = norm;
  }
  if (typeof b.remoteToken === "string") {
    next.remoteToken = b.remoteToken.trim();
  }
  const saved = await setMaiaSettings(next);
  return NextResponse.json({ ...publicMaiaSettings(saved), available: await maiaAvailable() });
}
