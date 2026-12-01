import "server-only";
import type { InStatement } from "@libsql/client";
import { db } from "@/db/client";
import { START_FEN, playUci, positionKey, replaySanFromUci, sideToMove, uciToSan } from "@/lib/chess/position";
import type { Color } from "@/lib/chess/types";
import { gamesFromPgnText } from "./import/pgn";
import { getRepertoire, setRepMove } from "./repertoire";
import { repertoirePaths } from "./training";

/**
 * Backup and export (PLAN.md section 8, phase 6). A backup holds everything you
 * made or earned: games and their analysis, lesson progress, repertoire,
 * review cards and history, puzzle attempts and ratings, coach conversations,
 * and settings. It leaves out API keys and tokens, your engine servers (their
 * addresses and access tokens belong to this computer), the puzzle collection
 * (re-importable) and caches.
 */
const TABLES = [
  "games",
  "course_progress",
  "lesson_progress",
  "repertoire",
  "srs_cards",
  "review_log",
  "puzzle_attempts",
  "skill_ratings",
  "coach_threads",
  "coach_messages",
  "explanations",
  "settings",
  "analyses",
  "user_databases",
  "user_games",
  "saved_searches",
  "clipboard_games",
  "player_profiles",
  "player_aliases",
  // PLAN-3: positions to punish found at your level, your master-games study list and guess-the-move games, sparring positions and their records.
  "common_mistakes",
  "study_games",
  "guess_games",
  "sparring_positions",
] as const;

/** Settings that never leave this computer in a backup, and that a restore never touches (keys, and paths to files on this machine). */
export const LOCAL_SETTINGS = ["anthropicKey", "geminiKey", "lichessToken", "twitch", "youtubeKey", "engines", "books", "maia", "tablebase", "courseVideoDirs", "gigabase", "updatesCache"] as const;
const SECRET_SETTINGS = new Set<string>(LOCAL_SETTINGS);

const BAD_FILE = "That file isn't a Bastion backup.";
const DAMAGED = "That backup is damaged or was changed by hand, so it wasn't loaded. Nothing in the app has changed.";
const isRow = (r: unknown): r is Record<string, unknown> => typeof r === "object" && r !== null && !Array.isArray(r);

export interface Backup {
  app: "bastion" | "outpost";
  version: 1;
  exportedAt: string;
  tables: Record<string, Record<string, unknown>[]>;
}

const client = () => db.$client;

export async function exportBackup(): Promise<Backup> {
  const tables: Backup["tables"] = {};
  for (const t of TABLES) {
    const r = await client().execute(`select * from ${t}`);
    const rows = r.rows.map((row) => Object.fromEntries(r.columns.map((c) => [c, row[c] as unknown])));
    tables[t] = t === "settings" ? rows.filter((row) => !SECRET_SETTINGS.has(String(row.key))) : rows;
  }
  return { app: "bastion", version: 1, exportedAt: new Date().toISOString(), tables };
}

/** Replaces everything in the backed-up tables with the backup. Keys and tokens on this computer are kept. */
export async function restoreBackup(b: unknown): Promise<{ restored: Record<string, number> }> {
  const backup = b as Backup;
  if (!isRow(backup) || (backup.app !== "bastion" && backup.app !== "outpost") || backup.version !== 1 || !isRow(backup.tables)) {
    throw new Error(BAD_FILE);
  }
  // Only columns that exist now, so a backup from an older version still loads.
  const columns: Record<string, Set<string>> = {};
  for (const t of TABLES) {
    const info = await client().execute(`pragma table_info(${t})`);
    columns[t] = new Set(info.rows.map((r) => String(r.name)));
  }
  const statements: InStatement[] = [];
  const restored: Record<string, number> = {};
  for (const t of TABLES) {
    // A table the backup doesn't have (an older version made it) is left as it is.
    if (!Array.isArray(backup.tables[t])) continue;
    const rows = backup.tables[t];
    if (!rows.every(isRow)) throw new Error(DAMAGED);
    statements.push(
      t === "settings"
        ? { sql: `delete from settings where key not in (${LOCAL_SETTINGS.map(() => "?").join(", ")})`, args: [...LOCAL_SETTINGS] }
        : { sql: `delete from ${t}`, args: [] },
    );
    let n = 0;
    for (const row of rows) {
      if (t === "settings" && SECRET_SETTINGS.has(String(row.key))) continue;
      const cols = Object.keys(row).filter((c) => columns[t].has(c));
      if (!cols.length) continue;
      statements.push({
        sql: `insert or replace into ${t} (${cols.map((c) => `"${c}"`).join(", ")}) values (${cols.map(() => "?").join(", ")})`,
        args: cols.map((c) => {
          const v = row[c];
          return v === undefined ? null : typeof v === "object" && v !== null ? JSON.stringify(v) : (v as string | number | null);
        }),
      });
      n++;
    }
    restored[t] = n;
  }
  // One transaction: either the whole backup loads or nothing changes.
  try {
    await client().batch(statements, "write");
  } catch (e) {
    console.error("Restore failed", e);
    throw new Error(DAMAGED);
  }
  return { restored };
}

/** All your games as one PGN file. */
export async function exportGamesPgn(): Promise<string> {
  const r = await client().execute("select pgn from games order by played_at");
  return r.rows.map((row) => String(row.pgn).trim()).join("\n\n") + "\n";
}

/**
 * Your repertoire for one colour as PGN: one game per line, from the start
 * position to the end of what you've prepared.
 */
export async function exportRepertoirePgn(side: Color): Promise<string> {
  const rep = await getRepertoire(side);
  const paths = repertoirePaths(rep, side);
  // A line ends where your prepared move leads to a position with no further preparation.
  const lines: string[][] = [];
  for (const [key, path] of paths) {
    const m = rep.get(key)!;
    const full = [...path, m.uci];
    const after = playUci(m.fen, m.uci);
    const continues = [...paths.values()].some((p) => p.length > full.length && full.every((u, i) => p[i] === u));
    if (after && !continues) lines.push(full);
  }
  const date = new Date().toISOString().slice(0, 10).replace(/-/g, ".");
  return (
    lines
      .sort((a, b) => a.join(" ").localeCompare(b.join(" ")))
      .map((ucis, i) => {
        const moves = replaySanFromUci(START_FEN, ucis);
        const body = moves.map((m, j) => (j % 2 === 0 ? `${j / 2 + 1}. ${m.san}` : m.san)).join(" ");
        return [
          `[Event "Bastion repertoire, ${side === "white" ? "White" : "Black"}, line ${i + 1}"]`,
          `[Date "${date}"]`,
          `[White "${side === "white" ? "You" : "?"}"]`,
          `[Black "${side === "black" ? "You" : "?"}"]`,
          `[Result "*"]`,
          "",
          `${body} *`,
        ].join("\n");
      })
      .join("\n\n") + "\n"
  );
}

/** Adds the moves you play in each game of a PGN to your repertoire for one colour. Your existing choices are kept. */
export async function importRepertoirePgn(side: Color, pgn: string): Promise<{ added: number; kept: number; games: number }> {
  const games = gamesFromPgnText(pgn);
  const rep = await getRepertoire(side);
  let added = 0;
  let kept = 0;
  for (const g of games) {
    let fen = g.startFen;
    for (const u of g.moves.slice(0, 40)) {
      if (sideToMove(fen) === side) {
        const have = rep.get(positionKey(fen));
        if (!have) {
          await setRepMove(side, fen, u, "pgn");
          rep.set(positionKey(fen), { fen, uci: u, san: uciToSan(fen, u) ?? u, source: "pgn" });
          added++;
        } else if (uciToSan(fen, have.uci) !== uciToSan(fen, u)) {
          kept++;
          break;
        }
      }
      const next = playUci(fen, u);
      if (!next) break;
      fen = next;
    }
  }
  return { added, kept, games: games.length };
}
