import "server-only";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db/client";
import { commonMistakes, games } from "@/db/schema";
import { START_FEN, gamePositions, playUci, positionKey, sideToMove, uciToSan } from "@/lib/chess/position";
import type { Color } from "@/lib/chess/types";
import type { ScoredLine } from "@/lib/engine/uci";
import { analyse } from "./coach/engine";
import { bandsFor, explore } from "./openings/explorer";
import { maiaAvailable, maiaPredict } from "./maia";
import { playerRating } from "./profile";
import { clubLevel } from "./refdb";
import { getRepertoire } from "./repertoire";
import { repertoirePaths } from "./training";

/**
 * Common mistakes at your level, in your repertoire (PLAN-3 phase 22). For
 * each repertoire position where your opponent is to move:
 *   1. the replies people at your level play at least 5% of the time, from
 *      the first source with enough games: your own opponents, club-level
 *      games in your databases, then Lichess statistics by rating (only with a
 *      saved token), then Maia-3's prediction for your rating (phase 29: a
 *      model of human play, so it answers where no games do);
 *   2. each reply and the best move are evaluated by the engine at depth 20;
 *   3. a reply that loses a pawn's worth or more is kept, with the line that
 *      punishes it.
 * Every entry says which source its numbers came from.
 */

export const MIN_SHARE = 0.05;
export const MIN_LOSS = 1;
const DEPTH = 20;
const ENOUGH = { mine: 10, club: 30, lichess: 30, maia: 0 } as const;

export type Source = keyof typeof ENOUGH;

export interface Reply {
  uci: string;
  san: string;
  games: number;
  share: number;
}

/** Your opponents' replies in your own games, by position: built once per scan. */
async function opponentIndex(side: Color): Promise<Map<string, Map<string, number>>> {
  const rows = await db.select({ startFen: games.startFen, moves: games.moves }).from(games).where(eq(games.playerColor, side));
  const out = new Map<string, Map<string, number>>();
  for (const g of rows) {
    if (g.startFen !== START_FEN) continue;
    const fens = gamePositions(g.startFen, g.moves.slice(0, 30));
    for (let i = 0; i < fens.length - 1; i++) {
      if (sideToMove(fens[i]) === side) continue;
      const k = positionKey(fens[i]);
      const m = out.get(k) ?? new Map<string, number>();
      m.set(g.moves[i], (m.get(g.moves[i]) ?? 0) + 1);
      out.set(k, m);
    }
  }
  return out;
}

/** The replies played at your level from a position, from the first source with enough games. */
export async function repliesAtLevel(fen: string, mine: Map<string, Map<string, number>>, rating: number, useMaia = false): Promise<{ source: Source; total: number; replies: Reply[] } | null> {
  const pick = (source: Source, counts: { uci: string; san?: string; n: number }[]) => {
    const total = counts.reduce((n, c) => n + c.n, 0);
    if (total < ENOUGH[source]) return null;
    const replies = counts
      .map((c) => ({ uci: c.uci, san: c.san ?? uciToSan(fen, c.uci) ?? c.uci, games: c.n, share: c.n / total }))
      .filter((r) => r.share >= MIN_SHARE)
      .sort((a, b) => b.share - a.share);
    return { source, total, replies };
  };
  const own = mine.get(positionKey(fen));
  if (own) {
    const r = pick("mine", [...own].map(([uci, n]) => ({ uci, n })));
    if (r) return r;
  }
  const club = await clubLevel(fen).catch(() => null);
  if (club && club.databases > 0) {
    const r = pick("club", club.moves.map((m) => ({ uci: m.uci, san: m.san, n: m.white + m.draws + m.black })));
    if (r) return r;
  }
  const li = await explore("lichess", fen, { ratings: bandsFor(rating) });
  if (li.ok) {
    const r = pick("lichess", li.data.moves.map((m) => ({ uci: m.uci, san: m.san, n: m.white + m.draws + m.black })));
    if (r) return r;
  }
  if (useMaia) {
    // Maia's shares are predictions, not counts: "games" stays 0.
    const m = await maiaPredict({ fen, elo: rating, top: 10 }).catch(() => null);
    if (m?.moves.length) {
      const replies = m.moves
        .filter((x) => x.p >= MIN_SHARE)
        .map((x) => ({ uci: x.uci, san: uciToSan(fen, x.uci) ?? x.uci, games: 0, share: x.p }));
      return { source: "maia", total: 0, replies };
    }
  }
  return null;
}

/** An evaluation in pawns for `side`, with mates counted as 15. */
export function pawnsFor(line: Pick<ScoredLine, "cp" | "mate">, side: Color): number {
  const sign = side === "white" ? 1 : -1;
  if (line.mate !== null && line.mate !== undefined) return line.mate * sign > 0 ? 15 : -15;
  return Math.max(-15, Math.min(15, ((line.cp ?? 0) * sign) / 100));
}

interface ScanState {
  running: boolean;
  side: Color | null;
  done: number;
  total: number;
  found: number;
  error: string | null;
}
const g = globalThis as unknown as { __outpostCommon?: ScanState };
const state: ScanState = (g.__outpostCommon ??= { running: false, side: null, done: 0, total: 0, found: 0, error: null });

export function scanStatus(): ScanState {
  return { ...state };
}

/** Starts a scan of one side's repertoire in the background. Returns at once. */
export function startScan(side: Color): boolean {
  if (state.running) return false;
  Object.assign(state, { running: true, side, done: 0, total: 0, found: 0, error: null });
  void scan(side)
    .catch((e) => {
      state.error = e instanceof Error ? e.message : String(e);
      console.error(e);
    })
    .finally(() => {
      state.running = false;
    });
  return true;
}

async function scan(side: Color) {
  const rep = await getRepertoire(side);
  const paths = repertoirePaths(rep, side);
  const targets = new Map<string, { fen: string; path: string[] | null }>();
  for (const [key, m] of rep) {
    const fen = playUci(m.fen, m.uci);
    if (!fen) continue;
    const k = positionKey(fen);
    if (!targets.has(k)) targets.set(k, { fen, path: paths.has(key) ? [...paths.get(key)!, m.uci] : null });
  }
  state.total = targets.size;
  const mine = await opponentIndex(side);
  const rating = await playerRating();
  const keep: (typeof commonMistakes.$inferInsert)[] = [];
  const useMaia = await maiaAvailable();
  for (const { fen, path } of targets.values()) {
    const at = await repliesAtLevel(fen, mine, rating, useMaia);
    if (at && at.replies.length) {
      const best = (await analyse(fen, { depth: DEPTH, multiPv: 1 })).lines[0];
      if (best) {
        const bestPawns = pawnsFor(best, sideToMove(fen));
        for (const r of at.replies) {
          if (r.uci === best.pv[0]) continue;
          const after = playUci(fen, r.uci);
          if (!after) continue;
          const a = await analyse(after, { depth: DEPTH, multiPv: 1 });
          const line = a.lines[0];
          if (!line?.pv[0]) continue;
          const loss = bestPawns - pawnsFor(line, sideToMove(fen));
          if (loss < MIN_LOSS) continue;
          keep.push({
            side,
            positionKey: positionKey(fen),
            fen,
            path,
            replyUci: r.uci,
            replySan: r.san,
            share: r.share,
            games: Math.round(r.share * at.total),
            source: at.source,
            loss: Math.round(loss * 10) / 10,
            refutation: line.pv.slice(0, 6),
            depth: a.depth,
            createdAt: new Date(),
          });
          state.found = keep.length;
        }
      }
    }
    state.done++;
  }
  // A fresh scan replaces the last one for this side.
  await db.delete(commonMistakes).where(eq(commonMistakes.side, side));
  if (keep.length) await db.insert(commonMistakes).values(keep);
}

export type CommonMistake = typeof commonMistakes.$inferSelect;

/** The stored common mistakes for a side, most often played first. */
export async function listCommonMistakes(side: Color): Promise<CommonMistake[]> {
  return db.select().from(commonMistakes).where(eq(commonMistakes.side, side)).orderBy(desc(commonMistakes.share));
}
