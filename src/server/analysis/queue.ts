import "server-only";
import { existsSync } from "node:fs";
import os from "node:os";
import { and, asc, desc, eq, gt, inArray } from "drizzle-orm";
import { db } from "@/db/client";
import { games, positionEvals, settings } from "@/db/schema";
import type { PositionEval, StoredAnalysis } from "@/lib/analysis/types";
import { gameEnd, gamePositions, positionKey } from "@/lib/chess/position";
import { validateEngineSettings } from "@/lib/engine/config";
import { createLocalProcessEngine, createNodeEngine } from "@/lib/engine/node";
import { connectRemoteEngine } from "@/lib/engine/remote";
import type { Engine } from "@/lib/engine/types";
import type { ScoredLine } from "@/lib/engine/uci";
import { followUpGame } from "../follow-up";
import { storeSummary } from "../review-data";

/**
 * Background analysis of imported games, one game at a time, newest first.
 * Positions within a game are shared out across a small pool of engines.
 * Two passes (PLAN.md 6.1): every position at a fast depth, then a deeper
 * look at both sides of any move that looked like a mistake. Every result is
 * cached per position, so openings shared between games are analysed once.
 */

const FAST_DEPTH = 16;
const DEEP_DEPTH = 20;
const DEEP_THRESHOLD = 8; // win-% points lost that earns a second look
/** Your latest this many games get the deeper second pass. */
const DEEP_GAMES = 300;

export interface QueueStatus {
  running: boolean;
  current: { gameId: string; done: number; total: number } | null;
  pending: number;
  engine: string | null;
}

interface QueueState {
  running: boolean;
  current: QueueStatus["current"];
  engine: string | null;
  /** Games asked for by hand: analysed before the backlog. */
  front: string[];
}

const g = globalThis as unknown as { __outpostQueue?: QueueState };
const state: QueueState = (g.__outpostQueue ??= { running: false, current: null, engine: null, front: [] });
state.front ??= [];

export async function queueStatus(): Promise<QueueStatus> {
  const pending = await db.$count(games, inArray(games.analysisStatus, ["pending", "running"]));
  return { running: state.running, current: state.current, pending, engine: state.engine };
}

/** Starts working through pending games if it isn't already. Returns immediately. */
export function startQueue(): void {
  if (state.running) return;
  state.running = true;
  void run()
    .catch(async (e) => {
      if (!(e instanceof EngineStartError)) {
        // Anything else (the database was busy, say) leaves the waiting games waiting; the next visit resumes them.
        console.error("The analysis queue stopped:", e);
        return;
      }
      // The engine couldn't start at all: tell the player on the waiting games rather than failing silently.
      const message = `The analysis engine couldn't start: ${e.message}`;
      console.error(message);
      await db
        .update(games)
        .set({ analysisStatus: "error", analysisError: message.slice(0, 300) })
        .where(inArray(games.analysisStatus, ["pending", "running"]))
        .catch(() => {});
    })
    .finally(() => {
      state.running = false;
      state.current = null;
    });
}

class EngineStartError extends Error {}

const TRANSIENT = /SQLITE_BUSY|database is locked|Failed query/i;
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface Pool {
  engines: Engine[];
  label: string;
  fastDepth: number;
  deepDepth: number;
  /** Working through a long backlog (a whole-history import): more engines, and capped deep looks. */
  backlog?: boolean;
  close(): void;
}

/** Uses the remote server or local UCI engine chosen in Settings if available, otherwise bundled Stockfish in child processes. */
async function openPool(): Promise<Pool> {
  const row = await db.query.settings.findFirst({ where: eq(settings.key, "engines") });
  const parsed = row ? validateEngineSettings(row.value) : null;
  const server = parsed?.ok ? parsed.value.servers.find((s) => s.id === parsed.value.active) : undefined;
  if (server) {
    try {
      const engine = await connectRemoteEngine(server, { timeoutMs: 6000 });
      // The bridge allows two connections by default; one stays free for the analysis board.
      return {
        engines: [engine],
        label: `${server.name}${engine.name ? `, ${engine.name}` : ""}`,
        fastDepth: Math.max(FAST_DEPTH, Math.min(server.depth - 4, 22)),
        deepDepth: Math.max(DEEP_DEPTH, Math.min(server.depth, 26)),
        close: () => engine.destroy(),
      };
    } catch {
      // Fall through to local engines.
    }
  }
  const backlog = await db.$count(games, eq(games.analysisStatus, "pending"));
  // Honour a configured local native engine (e.g. Stockfish .exe) when active in Settings.
  const local = parsed?.ok ? parsed.value.locals.find((l) => l.id === parsed.value.active) : undefined;
  if (local && existsSync(/*turbopackIgnore: true*/ local.path)) {
    const cores = Math.max(1, os.cpus().length);
    const workers = backlog > 20 ? Math.max(1, Math.min(4, Math.floor(cores / 2))) : 1;
    const threads = local.threads
      ? Math.max(1, Math.floor(local.threads / workers))
      : Math.max(1, Math.floor(cores / (workers * 2)));
    const hashMb = local.hashMb ? Math.max(32, Math.floor(local.hashMb / workers)) : 128;
    const engines = Array.from({ length: workers }, () =>
      createLocalProcessEngine(local.path, { threads, hashMb, syzygy: local.syzygy }),
    );
    try {
      await Promise.all(engines.map((e) => e.whenReady()));
      const idName = engines[0].name;
      return {
        engines,
        label: `${local.name}${idName && !local.name.includes(idName) ? ` (${idName})` : ""}`,
        fastDepth: Math.max(FAST_DEPTH, Math.min(local.depth - 4, 20)),
        deepDepth: Math.max(DEEP_DEPTH, Math.min(local.depth, 24)),
        backlog: backlog > 20,
        close: () => engines.forEach((e) => e.destroy()),
      };
    } catch {
      engines.forEach((e) => e.destroy());
      // Fall through to bundled lite engine.
    }
  }
  // A backlog (a whole-history import) gets half the cores, up to 12; day-to-day analysis stays light.
  const size = backlog > 20 ? Math.max(1, Math.min(12, Math.floor(os.cpus().length / 2))) : Math.max(1, Math.min(4, Math.floor(os.cpus().length / 4)));
  const engines = Array.from({ length: size }, () => createNodeEngine("lite-single"));
  try {
    await Promise.all(engines.map((e) => e.whenReady()));
  } catch (err) {
    engines.forEach((e) => e.destroy());
    throw err;
  }
  return {
    engines,
    label: "Stockfish 19 lite (on this computer)",
    fastDepth: FAST_DEPTH,
    deepDepth: DEEP_DEPTH,
    backlog: backlog > 20,
    close: () => engines.forEach((e) => e.destroy()),
  };
}

function toEval(line: ScoredLine, depth: number): PositionEval {
  return { cp: line.cp, mate: line.mate, whiteWin: line.whiteWin, depth: line.depth || depth, pv: line.pv.slice(0, 10) };
}

/** Evaluation for a finished position (mate, stalemate), decided by the rules. */
function terminal(fen: string): PositionEval | null {
  const end = gameEnd(fen);
  if (!end) return null;
  if (end.kind === "checkmate") return { cp: null, mate: 0, whiteWin: end.winner === "white" ? 100 : 0, depth: 0, pv: [] };
  return { cp: 0, mate: null, whiteWin: 50, depth: 0, pv: [] };
}

async function cached(fen: string, depth: number): Promise<PositionEval | null> {
  const waiting = toStore.get(positionKey(fen));
  if (waiting && waiting.e.depth >= depth) return waiting.e;
  const row = await db.query.positionEvals.findFirst({ where: eq(positionEvals.positionKey, positionKey(fen)) });
  if (!row || row.depth < depth) return null;
  // The engine's first choice, wherever it sits in the stored list.
  const lines = row.lines as ScoredLine[];
  const line = lines.find((l) => l.multipv === 1) ?? lines[0];
  return line ? toEval(line, row.depth) : null;
}

/**
 * Evaluations waiting to be cached. They're written once per game in one
 * transaction: a write per position meant a disk sync per position, which left
 * the engines idle three quarters of the time (PLAN-4 phase 32).
 */
const toStore = new Map<string, { e: PositionEval; engine: string }>();

function store(fen: string, e: PositionEval, engine: string) {
  if (e.pv.length === 0 || e.depth < 14) return;
  const key = positionKey(fen);
  const waiting = toStore.get(key);
  if (!waiting || waiting.e.depth < e.depth) toStore.set(key, { e, engine });
}

/** Writes the waiting evaluations, keeping whichever is deeper where one is already stored. */
async function flushStore() {
  if (!toStore.size) return;
  const now = Date.now();
  const batch = [...toStore.entries()];
  const statements = batch.map(([key, { e, engine }]) => {
    const line: ScoredLine = { multipv: 1, depth: e.depth, cp: e.cp, mate: e.mate, whiteWin: e.whiteWin, pv: e.pv };
    return {
      sql: `insert into position_evals (position_key, depth, multi_pv, lines, engine, updated_at) values (?, ?, 1, ?, ?, ?)
            on conflict(position_key) do update set depth = excluded.depth, multi_pv = 1, lines = excluded.lines, engine = excluded.engine, updated_at = excluded.updated_at
            where excluded.depth > position_evals.depth`,
      args: [key, e.depth, JSON.stringify([line]), engine, now],
    };
  });
  await db.$client.batch(statements, "write");
  for (const [key, entry] of batch) {
    if (toStore.get(key) === entry) toStore.delete(key);
  }
}

/** Analyses the given positions across the pool, filling `out`. */
async function analyseAll(pool: Pool, fens: string[], indexes: number[], depth: number, out: PositionEval[], onDone: () => void, movetime = 30_000) {
  let next = 0;
  let failed = false;
  const worker = async (engine: Engine) => {
    while (!failed && next < indexes.length) {
      const i = indexes[next++];
      const fen = fens[i];
      const known = terminal(fen) ?? (await cached(fen, depth));
      if (known) {
        out[i] = known;
      } else {
        // No answer (a timeout or a crashed engine) gets one more try. Guessing "equal" instead would
        // make the moves either side of it look like blunders, so the game's analysis fails and can be retried.
        let line: ScoredLine | undefined;
        for (let attempt = 0; attempt < 2 && !line && !failed; attempt++) {
          const result = await engine.analyse(fen, { depth, multiPv: 1, movetime });
          line = result?.lines.find((l) => l.multipv === 1) ?? result?.lines[0];
        }
        if (failed) return;
        if (!line) {
          failed = true;
          throw new Error("The engine didn't answer for one of the positions, so this game wasn't reviewed. Try again.");
        }
        out[i] = toEval(line, depth);
        store(fen, out[i], pool.label);
      }
      onDone();
    }
  };
  await Promise.all(pool.engines.map(worker));
}

async function analyseGame(pool: Pool, id: string) {
  const game = await db.query.games.findFirst({ where: eq(games.id, id) });
  if (!game) return;
  if (!Array.isArray(game.moves) || game.moves.length === 0) throw new Error("This game has no moves to analyze.");
  const fens = gamePositions(game.startFen, game.moves);
  const evals: PositionEval[] = new Array(fens.length);
  const all = fens.map((_, i) => i);
  let done = 0;
  state.current = { gameId: id, done: 0, total: fens.length };
  const tick = () => {
    done++;
    state.current = { gameId: id, done: Math.min(done, fens.length), total: fens.length };
  };

  await analyseAll(pool, fens, all, pool.fastDepth, evals, tick);

  // Second pass: look deeper either side of any move that seems to lose ground.
  const deeper = new Set<number>();
  for (let i = 0; i < fens.length - 1; i++) {
    const moverWhite = fens[i].split(" ")[1] === "w";
    const before = moverWhite ? evals[i].whiteWin : 100 - evals[i].whiteWin;
    const after = moverWhite ? evals[i + 1].whiteWin : 100 - evals[i + 1].whiteWin;
    if (before - after >= DEEP_THRESHOLD) {
      deeper.add(i);
      deeper.add(i + 1);
    }
  }
  // The deeper look is for games you'll train from: your latest DEEP_GAMES. Older history gets the fast pass only
  // (it took ten times longer than the first pass on a mistake-heavy game), and in a backlog each position is capped.
  const newer = game.playedAt ? await db.$count(games, gt(games.playedAt, game.playedAt)) : 0;
  if (deeper.size && newer < DEEP_GAMES) {
    state.current = { gameId: id, done: fens.length, total: fens.length + deeper.size };
    done = fens.length;
    const list = [...deeper].filter((i) => !terminal(fens[i]));
    await analyseAll(
      pool,
      fens,
      list,
      pool.deepDepth,
      evals,
      () => {
        done++;
        state.current = { gameId: id, done, total: fens.length + deeper.size };
      },
      pool.backlog ? 2000 : 30_000,
    );
  }

  // The cache is a convenience: a failed write (the file was busy) mustn't fail the game.
  await flushStore().catch((e) => console.error("Caching evaluations failed:", e));
  const analysis: StoredAnalysis = { version: 1, depth: pool.fastDepth, engine: pool.label, positions: evals };
  await db
    .update(games)
    .set({ analysis, analysisStatus: "done", analysisError: null, analysisEngine: pool.label, analysedAt: new Date() })
    .where(eq(games.id, id));
  await storeSummary(id).catch((e) => console.error(`Storing the summary of game ${id} failed:`, e));
  // The game now feeds your training: mistake cards, and a check of where it left your repertoire.
  await followUpGame(id).catch((e) => console.error(`Following up game ${id} failed:`, e));
}

async function run() {
  // Games left "running" by a restart go back in the queue.
  await db.update(games).set({ analysisStatus: "pending" }).where(eq(games.analysisStatus, "running"));
  let pool: Pool | null = null;
  let busyInARow = 0;
  try {
    for (;;) {
      // A game asked for by hand jumps the backlog.
      let id: string | null = null;
      while (state.front.length && !id) {
        const want = state.front.shift()!;
        const row = await db.query.games.findFirst({ where: and(eq(games.id, want), eq(games.analysisStatus, "pending")), columns: { id: true } });
        if (row) id = row.id;
      }
      if (!id) {
        const next = await db
          .select({ id: games.id })
          .from(games)
          .where(and(eq(games.analysisStatus, "pending")))
          .orderBy(desc(games.playedAt), asc(games.importedAt))
          .limit(1);
        if (next.length === 0) break;
        id = next[0].id;
      }
      try {
        pool ??= await openPool();
      } catch (e) {
        throw new EngineStartError(e instanceof Error ? e.message : String(e));
      }
      state.engine = pool.label;
      try {
        await db.update(games).set({ analysisStatus: "running" }).where(eq(games.id, id));
        await analyseGame(pool, id);
        busyInARow = 0;
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        if (TRANSIENT.test(message) && ++busyInARow <= 30) {
          // The database file was busy: the game goes back in the queue and the work carries on.
          await pause(1500);
          await db.update(games).set({ analysisStatus: "pending" }).where(eq(games.id, id)).catch(() => {});
          continue;
        }
        await db.update(games).set({ analysisStatus: "error", analysisError: message.slice(0, 300) }).where(eq(games.id, id)).catch(() => {});
        // A dropped engine connection: start a fresh pool for the next game.
        pool.close();
        pool = null;
      }
    }
  } finally {
    pool?.close();
  }
}

/** Puts games back in the queue (after an error, to re-analyse, or a skipped game asked for), ahead of any backlog. */
export async function requeue(ids: string[]) {
  if (ids.length === 0) return;
  await db.update(games).set({ analysisStatus: "pending", analysisError: null }).where(inArray(games.id, ids));
  state.front.push(...ids);
}
