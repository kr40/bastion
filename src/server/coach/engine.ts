import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import { positionEvals } from "@/db/schema";
import { positionKey } from "@/lib/chess/position";
import { createNodeEngine } from "@/lib/engine/node";
import type { Engine } from "@/lib/engine/types";
import type { ScoredLine } from "@/lib/engine/uci";

/**
 * Engine analysis for the coach's tools: the shared position cache first,
 * then a local Stockfish process, one position at a time.
 */
const g = globalThis as unknown as { __outpostCoachEngine?: { engine: Engine | null; chain: Promise<unknown> } };
const state = (g.__outpostCoachEngine ??= { engine: null, chain: Promise.resolve() });

function serial<T>(fn: () => Promise<T>): Promise<T> {
  const next = state.chain.then(fn, fn);
  state.chain = next.catch(() => {});
  return next;
}

async function getEngine(): Promise<Engine> {
  if (state.engine?.alive) return state.engine;
  const created = createNodeEngine("lite-single");
  state.engine = created;
  try {
    await created.whenReady();
    return created;
  } catch (err) {
    created.destroy();
    if (state.engine === created) state.engine = null;
    throw err;
  }
}

export async function analyse(fen: string, opts: { multiPv?: number; depth?: number } = {}): Promise<{ lines: ScoredLine[]; depth: number; source: string }> {
  const multiPv = opts.multiPv ?? 3;
  const depth = opts.depth ?? 18;
  const key = positionKey(fen);
  const cached = await db.query.positionEvals.findFirst({ where: eq(positionEvals.positionKey, key) });
  if (cached && cached.depth >= depth - 2 && cached.multiPv >= multiPv) {
    return { lines: (cached.lines as ScoredLine[]).slice(0, multiPv), depth: cached.depth, source: cached.engine };
  }
  return serial(async () => {
    const e = await getEngine();
    const r = await e.analyse(fen, { depth, multiPv, movetime: 8000 });
    const lines = r?.lines ?? [];
    if (lines.length && r) {
      const row = { positionKey: key, depth: r.depth, multiPv, lines, engine: e.name ?? "Stockfish", updatedAt: new Date() };
      if (!cached || cached.depth < r.depth || cached.multiPv < multiPv) {
        await db.insert(positionEvals).values(row).onConflictDoUpdate({ target: positionEvals.positionKey, set: row });
      }
    }
    return { lines, depth: r?.depth ?? 0, source: e.name ?? "Stockfish" };
  });
}
