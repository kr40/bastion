import "server-only";
import { and, count, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db/client";
import { analyses, userDatabases, userGames } from "@/db/schema";
import { type GameTree, ROOT, endOfLine, pathTo, stripAnnotations, treeFromPgn, treeToPgn } from "@/lib/chess/tree";
import { refGamePgn } from "@/server/refdb";

/**
 * What you add to games: analysis saved as you work on any game, and
 * databases of your own that hold games with all their annotations.
 */

// ---- Saved analysis -----------------------------------------------------------------

// "draft" is the analysis board's work that hasn't been saved anywhere yet: one copy, replaced as you go.
const KEY = /^(g:[A-Za-z0-9_-]{1,80}|ref:\d+-\d+|draft)$/;
export const validKey = (k: string) => KEY.test(k);

export async function getAnalysis(key: string): Promise<GameTree | null> {
  const [row] = await db.select().from(analyses).where(eq(analyses.key, key));
  return row ? (row.tree as unknown as GameTree) : null;
}

export async function saveAnalysis(key: string, tree: GameTree) {
  await db
    .insert(analyses)
    .values({ key, tree: tree as unknown as Record<string, unknown>, updatedAt: new Date() })
    .onConflictDoUpdate({ target: analyses.key, set: { tree: tree as unknown as Record<string, unknown>, updatedAt: new Date() } });
}

export async function deleteAnalysis(key: string) {
  await db.delete(analyses).where(eq(analyses.key, key));
}

// ---- Your databases --------------------------------------------------------------------

export async function listUserDbs() {
  const dbs = await db.select().from(userDatabases).orderBy(userDatabases.name);
  const counts = await db.select({ dbId: userGames.dbId, n: count() }).from(userGames).groupBy(userGames.dbId);
  const by = new Map(counts.map((c) => [c.dbId, c.n]));
  return dbs.map((d) => ({ ...d, games: by.get(d.id) ?? 0 }));
}

export async function createUserDb(name: string) {
  const [row] = await db.insert(userDatabases).values({ name: name.trim().slice(0, 80) || "My games", createdAt: new Date() }).returning();
  return row;
}

export async function renameUserDb(id: number, name: string) {
  await db.update(userDatabases).set({ name: name.trim().slice(0, 80) }).where(eq(userDatabases.id, id));
}

export async function deleteUserDb(id: number) {
  await db.delete(userGames).where(eq(userGames.dbId, id));
  await db.delete(userDatabases).where(eq(userDatabases.id, id));
}

/** Whether anything in the tree is more than moves. */
function hasAnnotations(tree: GameTree): boolean {
  return Object.values(tree.nodes).some((n) => n.comment || n.nag || n.pre || n.shapes?.length || n.critical || n.question || n.children.length > 1);
}

/** The listing columns, from the tree's headers and main line. */
function columnsOf(tree: GameTree) {
  const h = tree.headers;
  const num = (v?: string) => (v && Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : null);
  const clean = (v?: string) => (v && v !== "?" ? v.slice(0, 120) : null);
  return {
    white: clean(h.White) ?? "White",
    black: clean(h.Black) ?? "Black",
    event: clean(h.Event),
    date: clean(h.Date),
    result: h.Result ?? "*",
    whiteElo: num(h.WhiteElo),
    blackElo: num(h.BlackElo),
    eco: clean(h.ECO),
    plies: pathTo(tree, endOfLine(tree, ROOT)).length,
    annotated: hasAnnotations(tree),
  };
}

export async function listUserGames(dbId: number) {
  return db
    .select({
      id: userGames.id,
      dbId: userGames.dbId,
      white: userGames.white,
      black: userGames.black,
      event: userGames.event,
      date: userGames.date,
      result: userGames.result,
      whiteElo: userGames.whiteElo,
      blackElo: userGames.blackElo,
      eco: userGames.eco,
      plies: userGames.plies,
      annotated: userGames.annotated,
      updatedAt: userGames.updatedAt,
    })
    .from(userGames)
    .where(eq(userGames.dbId, dbId))
    .orderBy(desc(userGames.updatedAt));
}

export async function getUserGame(id: number) {
  const [row] = await db.select().from(userGames).where(eq(userGames.id, id));
  return row ? { id: row.id, dbId: row.dbId, tree: row.tree as unknown as GameTree, source: row.source } : null;
}

export async function saveUserGame(dbId: number, tree: GameTree, source: string | null = null): Promise<number> {
  const now = new Date();
  const [row] = await db
    .insert(userGames)
    .values({ dbId, ...columnsOf(tree), tree: tree as unknown as Record<string, unknown>, source, createdAt: now, updatedAt: now })
    .returning({ id: userGames.id });
  return row.id;
}

export async function updateUserGame(id: number, tree: GameTree) {
  await db
    .update(userGames)
    .set({ ...columnsOf(tree), tree: tree as unknown as Record<string, unknown>, updatedAt: new Date() })
    .where(eq(userGames.id, id));
}

const HEADER_KEYS = ["White", "Black", "Event", "Site", "Date", "Round", "Result", "WhiteElo", "BlackElo", "ECO", "Annotator"] as const;

/** Changes a game's headers (players, event, date, result, ratings, ECO). */
export async function updateHeaders(id: number, headers: Record<string, string>) {
  const g = await getUserGame(id);
  if (!g) throw new Error("Game not found");
  const next = { ...g.tree.headers };
  for (const k of HEADER_KEYS) {
    const v = headers[k];
    if (v === undefined) continue;
    if (v.trim()) next[k] = v.trim().slice(0, 120);
    else delete next[k];
  }
  await updateUserGame(id, { ...g.tree, headers: next });
}

/** Moves (or copies) games to another of your databases. */
export async function moveUserGames(ids: number[], toDb: number, copy: boolean) {
  if (!ids.length) return;
  if (!copy) {
    await db.update(userGames).set({ dbId: toDb, updatedAt: new Date() }).where(inArray(userGames.id, ids));
    return;
  }
  const rows = await db.select().from(userGames).where(inArray(userGames.id, ids));
  const now = new Date();
  for (const r of rows) {
    const { id: _id, ...rest } = r;
    void _id;
    await db.insert(userGames).values({ ...rest, dbId: toDb, createdAt: now, updatedAt: now });
  }
}

export async function deleteUserGames(ids: number[], dbId?: number) {
  if (!ids.length) return;
  await db.delete(userGames).where(dbId ? and(inArray(userGames.id, ids), eq(userGames.dbId, dbId)) : inArray(userGames.id, ids));
}

/** Copies reference-database games into one of your databases, with the moves and headers. */
export async function copyRefGames(refs: [number, number][], toDb: number): Promise<number> {
  let n = 0;
  for (const [d, id] of refs) {
    const pgn = await refGamePgn(d, id);
    if (!pgn) continue;
    const tree = treeFromPgn(pgn);
    if ("error" in tree) continue;
    await saveUserGame(toDb, tree, `ref:${d}-${id}`);
    n++;
  }
  return n;
}

/** Selected games, or a whole database, as one PGN file, with or without annotations. */
export async function exportPgn(opts: { dbId?: number; ids?: number[]; annotations: boolean }): Promise<string> {
  const rows = opts.ids?.length
    ? await db.select({ tree: userGames.tree }).from(userGames).where(inArray(userGames.id, opts.ids))
    : await db.select({ tree: userGames.tree }).from(userGames).where(eq(userGames.dbId, opts.dbId ?? -1));
  return rows
    .map((r) => {
      const tree = r.tree as unknown as GameTree;
      return treeToPgn(opts.annotations ? tree : stripAnnotations(tree));
    })
    .join("\n");
}
