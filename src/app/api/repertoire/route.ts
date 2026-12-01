import { connection, type NextRequest, NextResponse } from "next/server";
import { validateFen } from "@/lib/chess/position";
import type { Color } from "@/lib/chess/types";
import { addOpeningToRepertoire, copySetToMain, deleteSet, getRepertoire, importPgn, lessonMovesNotInRepertoire, listSets, recentLeftBook, removeOpeningFromRepertoire, removeRepMove, repertoireOpenings, repertoireTree, retention, setRepMove, setRepNote, suggestFromGames } from "@/server/repertoire";
import { applyMoves, proposeDeeper } from "@/server/deeper";

const side = (v: unknown): Color | null => (v === "white" || v === "black" ? v : null);
const setOf = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 60) : "main");

/**
 * GET ?side=white|black[&set=]     your repertoire moves for that side
 * GET ?side=…&tree=1[&set=]        the repertoire as a tree with each position's training status, and your sets
 * GET ?side=…&left=1               where your recent games left your main repertoire
 * GET ?side=…&lessonMoves=1        moves from finished lessons that you review but haven't put in your repertoire
 * GET ?side=…&suggest=1            moves you play consistently that aren't in your repertoire yet
 * GET ?retention=1                 opening-review answers per week
 */
export async function GET(request: NextRequest) {
  await connection();
  const q = request.nextUrl.searchParams;
  if (q.get("retention")) return NextResponse.json(await retention());
  const s = side(q.get("side"));
  if (!s) return NextResponse.json({ error: "side must be white or black" }, { status: 400 });
  const set = setOf(q.get("set"));
  if (q.get("tree")) return NextResponse.json({ rows: await repertoireTree(s, set), sets: await listSets(s), openings: set === "main" ? await repertoireOpenings(s) : null });
  if (q.get("left")) return NextResponse.json(await recentLeftBook(s));
  if (q.get("lessonMoves")) return NextResponse.json(await lessonMovesNotInRepertoire(s));
  if (q.get("suggest")) return NextResponse.json(await suggestFromGames(s));
  const rep = await getRepertoire(s, set);
  return NextResponse.json([...rep.entries()].map(([key, m]) => ({ key, ...m })));
}

/**
 * { action: "add", side, fen, uci, set? } sets your move in a position.
 * { action: "remove", side, fen, set? } removes it.
 * { action: "note", side, fen, note, set? } your note for the position.
 * { action: "addOpening", side, slug } adds an opening's lesson lines.
 * { action: "removeOpening", side, slug } takes them out again.
 * { action: "importPgn", side, pgn, set?, overwrite? } your side's moves from a PGN, all variations.
 * { action: "addMany", side, moves: [{ fen, uci }], set?, from?: "games" | "lessons" }
 * { action: "deleteSet", side, set } removes an experimental repertoire.
 * { action: "copyToMain", side, set } copies it into your main repertoire, keeping your existing choices.
 * { action: "deeperPreview", side, slug? | fromPath?, depth? } proposes further lines; writes nothing (PLAN-3 phase 27).
 * { action: "applyMoves", side, moves: [{ fen, uci, source }], take: [positionKey] } writes accepted moves; conflicts only where taken.
 */
export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const s = side(body?.side);
  if (!body || !s) return NextResponse.json({ error: "Bad request" }, { status: 400 });
  const set = setOf(body.set);
  try {
    if (body.action === "deeperPreview") {
      const fromPath = Array.isArray(body.fromPath) ? body.fromPath.filter((m): m is string => typeof m === "string" && /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(m)).slice(0, 60) : undefined;
      const depth = Math.min(12, Math.max(2, Number(body.depth) || 8));
      return NextResponse.json(await proposeDeeper({ side: s, slug: typeof body.slug === "string" ? body.slug : undefined, fromPath, depth }));
    }
    if (body.action === "applyMoves" && Array.isArray(body.moves)) {
      const moves = (body.moves as Record<string, unknown>[])
        .filter((m) => typeof m.fen === "string" && typeof m.uci === "string")
        .slice(0, 1000)
        .map((m) => ({ fen: m.fen as string, uci: m.uci as string, source: typeof m.source === "string" ? m.source : "deeper" }));
      const take = new Set(Array.isArray(body.take) ? body.take.filter((k): k is string => typeof k === "string") : []);
      return NextResponse.json(await applyMoves(s, moves, take));
    }
    if (body.action === "addOpening" && typeof body.slug === "string") {
      return NextResponse.json(await addOpeningToRepertoire(body.slug, s));
    }
    if (body.action === "removeOpening" && typeof body.slug === "string") {
      return NextResponse.json(await removeOpeningFromRepertoire(body.slug, s));
    }
    if (body.action === "importPgn" && typeof body.pgn === "string") {
      return NextResponse.json(await importPgn(s, body.pgn.slice(0, 2_000_000), set, body.overwrite === true));
    }
    if (body.action === "deleteSet") {
      if (set === "main") return NextResponse.json({ error: "The main repertoire can't be deleted" }, { status: 400 });
      await deleteSet(s, set);
      return NextResponse.json({ ok: true });
    }
    if (body.action === "copyToMain") {
      return NextResponse.json(await copySetToMain(s, set));
    }
    if (body.action === "addMany" && Array.isArray(body.moves)) {
      let added = 0;
      for (const m of body.moves.slice(0, 200) as { fen?: unknown; uci?: unknown }[]) {
        const v = typeof m?.fen === "string" ? validateFen(m.fen) : null;
        if (!v || "error" in v || typeof m.uci !== "string") continue;
        await setRepMove(s, v.fen, m.uci, body.from === "lessons" ? "lesson" : "your games", set);
        added++;
      }
      return NextResponse.json({ added });
    }
    const valid = typeof body.fen === "string" ? validateFen(body.fen) : { error: "Missing fen" };
    if ("error" in valid) return NextResponse.json({ error: valid.error }, { status: 400 });
    if (body.action === "add" && typeof body.uci === "string") {
      await setRepMove(s, valid.fen, body.uci, "manual", set);
      return NextResponse.json({ ok: true });
    }
    if (body.action === "remove") {
      await removeRepMove(s, valid.fen, set);
      return NextResponse.json({ ok: true });
    }
    if (body.action === "note" && typeof body.note === "string") {
      await setRepNote(s, valid.fen, body.note.slice(0, 2000), set);
      return NextResponse.json({ ok: true });
    }
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
