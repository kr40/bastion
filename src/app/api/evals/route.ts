import { eq } from "drizzle-orm";
import { type NextRequest, NextResponse } from "next/server";
import { db } from "@/db/client";
import { positionEvals } from "@/db/schema";
import { positionKey, validateFen } from "@/lib/chess/position";
import type { ScoredLine } from "@/lib/engine/uci";

/** Cached engine analysis for a position, or `null` if we haven't analysed it. */
export async function GET(request: NextRequest) {
  const fen = request.nextUrl.searchParams.get("fen");
  if (!fen) return NextResponse.json({ error: "Missing fen" }, { status: 400 });
  const valid = validateFen(fen);
  if ("error" in valid) return NextResponse.json({ error: valid.error }, { status: 400 });

  const row = await db.query.positionEvals.findFirst({
    where: eq(positionEvals.positionKey, positionKey(valid.fen)),
  });
  return NextResponse.json(row ? { depth: row.depth, multiPv: row.multiPv, lines: row.lines, engine: row.engine } : null);
}

function isLine(x: unknown): x is ScoredLine {
  if (typeof x !== "object" || x === null) return false;
  const l = x as Record<string, unknown>;
  return (
    typeof l.multipv === "number" &&
    typeof l.depth === "number" &&
    typeof l.whiteWin === "number" &&
    (l.cp === null || typeof l.cp === "number") &&
    (l.mate === null || typeof l.mate === "number") &&
    Array.isArray(l.pv) &&
    l.pv.length <= 64 &&
    l.pv.every((m) => typeof m === "string" && /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(m))
  );
}

/** Stores analysis, keeping whichever result is deeper. */
export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body.fen !== "string") return NextResponse.json({ error: "Missing fen" }, { status: 400 });
  const valid = validateFen(body.fen);
  if ("error" in valid) return NextResponse.json({ error: valid.error }, { status: 400 });

  const depth = Number(body.depth);
  const multiPv = Number(body.multiPv);
  const lines = body.lines;
  if (!Number.isInteger(depth) || depth < 1 || depth > 99) return NextResponse.json({ error: "Bad depth" }, { status: 400 });
  if (!Number.isInteger(multiPv) || multiPv < 1 || multiPv > 5) return NextResponse.json({ error: "Bad multiPv" }, { status: 400 });
  if (!Array.isArray(lines) || lines.length > 5 || !lines.every(isLine)) {
    return NextResponse.json({ error: "Bad lines" }, { status: 400 });
  }
  const engine = typeof body.engine === "string" ? body.engine.slice(0, 80) : "unknown";
  const key = positionKey(valid.fen);

  const existing = await db.query.positionEvals.findFirst({ where: eq(positionEvals.positionKey, key) });
  if (existing && (existing.depth > depth || (existing.depth === depth && existing.multiPv >= multiPv))) {
    return NextResponse.json({ stored: false });
  }
  const row = { positionKey: key, depth, multiPv, lines, engine, updatedAt: new Date() };
  await db
    .insert(positionEvals)
    .values(row)
    .onConflictDoUpdate({ target: positionEvals.positionKey, set: row });
  return NextResponse.json({ stored: true });
}
