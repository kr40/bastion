import { connection, type NextRequest, NextResponse } from "next/server";
import { positionKey, sideToMove, validateFen } from "@/lib/chess/position";
import { getRepertoire } from "@/server/repertoire";
import { myGamesAt, opponentsAt } from "@/server/prep";
import { fromAnotherSite } from "@/server/same-origin";

interface Shared {
  fen: string;
  /** The moves leading to it, SAN, when known. */
  line: string[];
  /** 0-based index of the first move in `line` (games from a set-up position start later). */
  from: number;
  /** The position the line starts from, when it isn't the usual one. */
  start?: string;
  /** What is being shown, in a few words. */
  title?: string;
  at: number;
}

// The position the board is showing, for a glance view in another window or on a phone. Kept in memory only.
const g = globalThis as unknown as { __outpostGlance?: Shared | null };

/**
 * GET                 → the position the analysis board last shared (or null)
 * GET ?fen=           → what you need at a glance there: your repertoire move and note, and what's been played
 * PUT { fen, line, from, start?, title? } → show this position on the second screen
 */
export async function GET(request: NextRequest) {
  await connection();
  const raw = request.nextUrl.searchParams.get("fen");
  if (raw === null) return NextResponse.json(g.__outpostGlance ?? null);
  const v = validateFen(raw);
  if ("error" in v) return NextResponse.json({ error: v.error }, { status: 400 });
  const turn = sideToMove(v.fen);
  const rep = await getRepertoire(turn);
  const mine = rep.get(positionKey(v.fen)) ?? null;
  // Your games: what you played here, and what opponents played against you.
  const [yours, theirs] = await Promise.all([myGamesAt(v.fen), opponentsAt(v.fen)]);
  return NextResponse.json({
    turn,
    repertoire: mine ? { san: mine.san, uci: mine.uci, note: mine.note ?? null } : null,
    yours: yours.moves.slice(0, 4),
    yoursTotal: yours.total,
    theirs: theirs.moves.slice(0, 4),
    theirsTotal: theirs.total,
  });
}

export async function PUT(request: NextRequest) {
  if (fromAnotherSite(request)) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const body = (await request.json().catch(() => null)) as { fen?: unknown; line?: unknown; from?: unknown; start?: unknown; title?: unknown } | null;
  const v = typeof body?.fen === "string" ? validateFen(body.fen) : null;
  if (!v || "error" in v) return NextResponse.json({ error: "Bad position" }, { status: 400 });
  const line = Array.isArray(body?.line) ? body.line.filter((s): s is string => typeof s === "string" && s.length < 10).slice(0, 300) : [];
  const from = Number.isInteger(body?.from) && (body!.from as number) >= 0 ? (body!.from as number) : 0;
  const start = typeof body?.start === "string" ? validateFen(body.start) : null;
  g.__outpostGlance = { fen: v.fen, line, from, start: start && !("error" in start) ? start.fen : undefined, title: typeof body?.title === "string" ? body.title.slice(0, 120) : undefined, at: Date.now() };
  return NextResponse.json({ ok: true });
}
