import { connection, type NextRequest, NextResponse } from "next/server";
import type { GameTree } from "@/lib/chess/tree";
import {
  copyRefGames,
  createUserDb,
  deleteUserDb,
  deleteUserGames,
  exportPgn,
  getUserGame,
  listUserDbs,
  listUserGames,
  moveUserGames,
  renameUserDb,
  saveUserGame,
  updateHeaders,
  updateUserGame,
} from "@/server/userdb";

const int = (v: unknown) => (Number.isInteger(Number(v)) && Number(v) > 0 ? Number(v) : null);
const ids = (v: unknown) => (Array.isArray(v) ? v.map(int).filter((n): n is number => n !== null).slice(0, 10_000) : []);
const looksLikeTree = (t: unknown): t is GameTree => !!t && typeof t === "object" && typeof (t as GameTree).startFen === "string" && typeof (t as GameTree).nodes === "object";

/**
 * GET                         your databases with their game counts
 * GET ?db=<id>                one database's games
 * GET ?game=<id>              one game with its tree
 * GET ?export=<db>[&ids=1,2][&annotations=0]   PGN download
 */
export async function GET(request: NextRequest) {
  await connection();
  const q = request.nextUrl.searchParams;
  const exp = int(q.get("export"));
  if (exp) {
    const pgn = await exportPgn({ dbId: exp, ids: ids((q.get("ids") ?? "").split(",").filter(Boolean)), annotations: q.get("annotations") !== "0" });
    return new NextResponse(pgn, { headers: { "content-type": "application/x-chess-pgn", "content-disposition": `attachment; filename="games.pgn"` } });
  }
  const game = int(q.get("game"));
  if (game) {
    const g = await getUserGame(game);
    return g ? NextResponse.json(g) : NextResponse.json({ error: "Game not found" }, { status: 404 });
  }
  const d = int(q.get("db"));
  if (d) return NextResponse.json({ games: await listUserGames(d) });
  return NextResponse.json({ databases: await listUserDbs() });
}

/**
 * { action: "create", name } | { action: "rename", id, name } | { action: "delete-db", id }
 * { action: "save", db, tree, source? }      a game from the analysis board into a database
 * { action: "update", id, tree }             the game's tree as edited
 * { action: "headers", id, headers }
 * { action: "move" | "copy", ids, to }
 * { action: "delete", ids }
 * { action: "copy-refs", refs: ["db-id", …], to }
 */
export async function POST(request: NextRequest) {
  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!b) return NextResponse.json({ error: "Bad request" }, { status: 400 });
  try {
    switch (b.action) {
      case "create":
        return NextResponse.json(await createUserDb(String(b.name ?? "")));
      case "rename":
        if (!int(b.id) || typeof b.name !== "string" || !b.name.trim()) break;
        await renameUserDb(int(b.id)!, b.name);
        return NextResponse.json({ ok: true });
      case "delete-db":
        if (!int(b.id)) break;
        await deleteUserDb(int(b.id)!);
        return NextResponse.json({ ok: true });
      case "save":
        if (!int(b.db) || !looksLikeTree(b.tree)) break;
        return NextResponse.json({ id: await saveUserGame(int(b.db)!, b.tree, typeof b.source === "string" ? b.source.slice(0, 100) : null) });
      case "update":
        if (!int(b.id) || !looksLikeTree(b.tree)) break;
        await updateUserGame(int(b.id)!, b.tree);
        return NextResponse.json({ ok: true });
      case "headers":
        if (!int(b.id) || !b.headers || typeof b.headers !== "object") break;
        await updateHeaders(int(b.id)!, b.headers as Record<string, string>);
        return NextResponse.json({ ok: true });
      case "move":
      case "copy":
        if (!int(b.to)) break;
        await moveUserGames(ids(b.ids), int(b.to)!, b.action === "copy");
        return NextResponse.json({ ok: true });
      case "delete":
        await deleteUserGames(ids(b.ids));
        return NextResponse.json({ ok: true });
      case "copy-refs": {
        if (!int(b.to) || !Array.isArray(b.refs)) break;
        const refs = b.refs
          .map((r) => /^(\d+)-(\d+)$/.exec(String(r)))
          .filter((m): m is RegExpExecArray => !!m)
          .map((m) => [Number(m[1]), Number(m[2])] as [number, number])
          .slice(0, 5000);
        return NextResponse.json({ copied: await copyRefGames(refs, int(b.to)!) });
      }
    }
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
  return NextResponse.json({ error: "Bad request" }, { status: 400 });
}
