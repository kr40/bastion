import { fromAnotherSite } from "@/server/same-origin";
import { connection, type NextRequest, NextResponse } from "next/server";
import { validateFen } from "@/lib/chess/position";
import { EngineUnavailable } from "@/server/engine";
import {
  addDatabase,
  addToClipboard,
  cancelImport,
  cleanPattern,
  cleanSearch,
  clearClipboard,
  clipboardGamesList,
  clipboardPgn,
  countGames,
  ecoCounts,
  mergeInitials,
  mergeNames,
  mergeObvious,
  nameSuggestions,
  searchStats,
  deleteSavedSearch,
  findDuplicates,
  listDatabases,
  listSavedSearches,
  openingReport,
  patternSearch,
  positionLookup,
  refGamePgn,
  removeDatabase,
  removeFromClipboard,
  renameDatabase,
  resumeImport,
  saveSearch,
  searchGames,
  treeAt,
} from "@/server/refdb";

const num = (v: unknown) => {
  const n = Number(v);
  return v !== null && v !== undefined && v !== "" && Number.isInteger(n) && n > 0 ? n : undefined;
};

/** "3-1245" -> [3, 1245] */
const parseRef = (v: unknown): [number, number] | null => {
  const m = /^(\d+)-(\d+)$/.exec(String(v ?? ""));
  return m ? [Number(m[1]), Number(m[2])] : null;
};

const refList = (v: unknown): [number, number][] => (Array.isArray(v) ? v.map(parseRef).filter((r): r is [number, number] => r !== null).slice(0, 5000) : []);

function failure(e: unknown) {
  const message = (e as Error).message;
  return NextResponse.json({ error: message, engine: e instanceof EngineUnavailable ? false : undefined }, { status: e instanceof EngineUnavailable ? 503 : 400 });
}

/**
 * GET                         → your reference databases with import progress, saved searches, clipboard size
 * GET ?search=1&…             → games matching the header filters (see cleanSearch)
 * GET ?count=1&…              → how many games match
 * GET ?stats=1&…              → results, ratings, years and length of every game that matches
 * GET ?ecos=1                 → games per ECO code
 * GET ?names=1[&q=]           → spellings that are probably the same player
 * GET ?game=<db>-<id>         → one game as PGN
 * GET ?fen=…[&db=]            → moves played from a position, with results (opening tree only)
 * GET ?position=…[&limit=][&supersede=1] → the reference panel: moves with ratings and years, the strongest games
 * GET ?report=…                → the opening report for a position
 * GET ?clipboard=1            → the clipboard's games
 * GET ?clipboard=pgn          → the clipboard as a PGN download
 */
export async function GET(request: NextRequest) {
  await connection();
  const q = request.nextUrl.searchParams;
  try {
    const game = q.get("game");
    if (game) {
      const ref = parseRef(game);
      if (!ref) return NextResponse.json({ error: "Bad game reference" }, { status: 400 });
      const pgn = await refGamePgn(...ref);
      return pgn ? new NextResponse(pgn, { headers: { "content-type": "application/x-chess-pgn" } }) : NextResponse.json({ error: "Game not found" }, { status: 404 });
    }
    const fen = q.get("fen");
    if (fen) {
      const valid = validateFen(fen);
      if ("error" in valid) return NextResponse.json({ error: valid.error }, { status: 400 });
      return NextResponse.json(await treeAt(valid.fen, num(q.get("db"))));
    }
    const position = q.get("position") ?? q.get("report");
    if (position) {
      const valid = validateFen(position);
      if ("error" in valid) return NextResponse.json({ error: valid.error }, { status: 400 });
      if (q.get("report")) return NextResponse.json(await openingReport(valid.fen));
      return NextResponse.json(await positionLookup(valid.fen, { limit: num(q.get("limit")), supersede: q.get("supersede") === "1" }));
    }
    if (q.get("ecos")) return NextResponse.json(await ecoCounts());
    if (q.get("names")) return NextResponse.json(await nameSuggestions((q.get("q") ?? "").slice(0, 80)));
    if (q.get("stats")) return NextResponse.json(await searchStats(cleanSearch(Object.fromEntries(q.entries()))));
    if (q.get("search") || q.get("count")) {
      const s = cleanSearch(Object.fromEntries(q.entries()));
      return NextResponse.json(q.get("count") ? { count: await countGames(s) } : await searchGames(s));
    }
    const clip = q.get("clipboard");
    if (clip === "pgn") {
      return new NextResponse(await clipboardPgn(), {
        headers: { "content-type": "application/x-chess-pgn", "content-disposition": 'attachment; filename="clipboard.pgn"' },
      });
    }
    if (clip) return NextResponse.json({ games: await clipboardGamesList() });
    const [list, searches, clipboard] = await Promise.all([listDatabases(), listSavedSearches(), clipboardGamesList().catch(() => [])]);
    return NextResponse.json({ ...list, searches, clipboard: clipboard.length });
  } catch (e) {
    return failure(e);
  }
}

/**
 * { action: "add", path, name? } | { action: "cancel" | "resume" | "remove" | "dedupe", id } | { action: "rename", id, name }
 * { action: "save-search", name, query } | { action: "delete-search", id }
 * { action: "clip-add" | "clip-remove", refs: ["db-id", …] } | { action: "clip-clear" }
 */
export async function POST(request: NextRequest) {
  // It reads files from this computer by path, so only Bastion's own pages may call it.
  if (fromAnotherSite(request)) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!b) return NextResponse.json({ error: "Bad request" }, { status: 400 });
  try {
    switch (b.action) {
      case "merge-obvious":
        return NextResponse.json(await mergeObvious());
      case "merge-initials":
        return NextResponse.json(await mergeInitials());
      case "merge-names": {
        const to = typeof b.to === "string" ? b.to.trim().slice(0, 200) : "";
        const from = Array.isArray(b.from) ? b.from.filter((x): x is string => typeof x === "string").slice(0, 50) : [];
        if (!to || from.length === 0) break;
        return NextResponse.json(await mergeNames(from, to));
      }
      case "add":
        if (typeof b.path !== "string" || !b.path.trim()) break;
        return NextResponse.json({ id: await addDatabase(b.path, typeof b.name === "string" ? b.name : undefined) });
      case "cancel":
      case "resume":
      case "remove":
      case "dedupe":
      case "rename": {
        const id = num(b.id);
        if (!id) break;
        if (b.action === "cancel") await cancelImport(id);
        else if (b.action === "resume") await resumeImport(id);
        else if (b.action === "remove") await removeDatabase(id);
        else if (b.action === "dedupe") return NextResponse.json({ duplicates: await findDuplicates(id) });
        else if (typeof b.name === "string" && b.name.trim()) await renameDatabase(id, b.name);
        return NextResponse.json({ ok: true });
      }
      case "save-search":
        if (typeof b.name !== "string" || !b.query || typeof b.query !== "object") break;
        return NextResponse.json(await saveSearch(b.name, cleanSearch(b.query as Record<string, unknown>)));
      case "delete-search": {
        const id = num(b.id);
        if (!id) break;
        await deleteSavedSearch(id);
        return NextResponse.json({ ok: true });
      }
      case "pattern": {
        const pq = cleanPattern(b);
        if (!pq.pieces?.length && !pq.material && !pq.turn) break;
        return NextResponse.json(await patternSearch(pq));
      }
      case "clip-add":
        await addToClipboard(refList(b.refs));
        return NextResponse.json({ ok: true });
      case "clip-remove":
        await removeFromClipboard(refList(b.refs));
        return NextResponse.json({ ok: true });
      case "clip-clear":
        await clearClipboard();
        return NextResponse.json({ ok: true });
    }
  } catch (e) {
    return failure(e);
  }
  return NextResponse.json({ error: "Bad request" }, { status: 400 });
}
