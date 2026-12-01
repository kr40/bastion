import { connection, type NextRequest, NextResponse } from "next/server";
import { validateFen } from "@/lib/chess/position";
import { addBook, bookById, bookMovesAt, bookRepertoire, getBookSettings, listBooks, removeBook, setPracticeBook } from "@/server/books";
import { previewMoves } from "@/server/deeper";
import { getRepertoire, setRepMove } from "@/server/repertoire";
import { positionKey } from "@/lib/chess/position";
import { fromAnotherSite } from "@/server/same-origin";

/**
 * GET                 → your Polyglot opening books, with their size and header note
 * GET ?fen=[&book=]   → the book moves in a position (one book, or each of your books)
 */
export async function GET(request: NextRequest) {
  await connection();
  const q = request.nextUrl.searchParams;
  const raw = q.get("fen");
  if (raw === null) return NextResponse.json(await listBooks());
  const v = validateFen(raw);
  if ("error" in v) return NextResponse.json({ error: v.error }, { status: 400 });
  const { books } = await getBookSettings();
  const pick = q.get("book");
  const out = [];
  for (const b of books.filter((x) => !pick || x.id === pick)) {
    try {
      out.push({ id: b.id, name: b.name, moves: bookMovesAt(b.path, v.fen) });
    } catch (e) {
      out.push({ id: b.id, name: b.name, moves: [], error: (e as Error).message });
    }
  }
  return NextResponse.json(out);
}

/**
 * { action: "add", name, path }   adds a book that's on this computer (read in place)
 * { action: "remove", id }
 * { action: "practice", id | null } the book the practice opponent plays from
 * { action: "bookPreview", id, side, plies?, minShare? } the book's lines for one side as a preview, with conflicts; writes nothing
 * { action: "toRepertoire", id, side, set?, plies?, minShare? } writes them; your existing moves are never replaced here
 */
export async function POST(request: NextRequest) {
  if (fromAnotherSite(request)) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ error: "Bad request" }, { status: 400 });
  try {
    if (body.action === "add" && typeof body.path === "string") return NextResponse.json(await addBook(typeof body.name === "string" ? body.name : "", body.path));
    if (body.action === "remove" && typeof body.id === "string") {
      await removeBook(body.id);
      return NextResponse.json({ ok: true });
    }
    if (body.action === "practice") {
      await setPracticeBook(typeof body.id === "string" ? body.id : null);
      return NextResponse.json({ ok: true });
    }
    if (body.action === "toRepertoire" && typeof body.id === "string" && (body.side === "white" || body.side === "black")) {
      const book = await bookById(body.id);
      if (!book) return NextResponse.json({ error: "That book isn't in your settings." }, { status: 404 });
      const plies = Math.min(30, Math.max(2, Number(body.plies) || 16));
      const minShare = Math.min(0.5, Math.max(0.01, Number(body.minShare) || 0.1));
      const set = typeof body.set === "string" && body.set.trim() ? body.set.trim().slice(0, 60) : "main";
      const lines = bookRepertoire(book.path, body.side, { plies, minShare });
      // Never a silent overwrite (PLAN-3 phase 27): a position where you already have a move keeps yours.
      const existing = await getRepertoire(body.side, set);
      let added = 0;
      for (const l of lines) {
        if (existing.has(positionKey(l.fen))) continue;
        await setRepMove(body.side, l.fen, l.uci, `book:${book.name}`.slice(0, 80), set);
        added++;
      }
      return NextResponse.json({ added, kept: lines.length - added, set });
    }
    if (body.action === "bookPreview" && typeof body.id === "string" && (body.side === "white" || body.side === "black")) {
      const book = await bookById(body.id);
      if (!book) return NextResponse.json({ error: "That book isn't in your settings." }, { status: 404 });
      const plies = Math.min(30, Math.max(2, Number(body.plies) || 16));
      const minShare = Math.min(0.5, Math.max(0.01, Number(body.minShare) || 0.1));
      const lines = bookRepertoire(book.path, body.side, { plies, minShare });
      return NextResponse.json({ proposals: await previewMoves(body.side, lines.map((l) => ({ ...l, source: "book" as const }))), total: lines.length, source: `book:${book.name}`.slice(0, 80) });
    }
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
