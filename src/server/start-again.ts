import "server-only";
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import type { InStatement } from "@libsql/client";
import { DATABASE_URL, db } from "@/db/client";
import { LOCAL_SETTINGS } from "./backup";

/**
 * "Start again" (PLAN-6, item 8): the app as it was when first installed, for trying it afresh or
 * handing the computer to someone else.
 *
 * What goes: everything you did (lessons, courses, the repertoire, review cards and their history,
 * puzzle attempts and ratings, drills, sparring, the study list, coach conversations, saved
 * analyses and searches) and the choices made at setup (your level, your accounts' automatic
 * fetching, where you are). With "games too", your games and the usernames they came from.
 *
 * What always stays: API keys and tokens, the engines, opening books, Maia and tablebases you
 * installed, the reference databases and your own databases, the puzzle collection, the engine's
 * saved evaluations (a cache of chess positions, not of you), and the courses made from books you
 * own (their progress goes; the courses stay).
 *
 * Before anything is removed the whole database is copied to data/backups, keys included: the
 * copy never leaves this computer, and putting it back in place of data/outpost.db undoes this.
 */

/** Tables that hold what you did. */
const ACTIVITY = [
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
  "analyses",
  "saved_searches",
  "clipboard_games",
  "common_mistakes",
  "study_games",
  "guess_games",
  "sparring_positions",
] as const;

/** Settings that stay whatever is chosen: keys, and what is installed on this computer. `coachConfig` says which key the coach uses. */
const KEPT_SETTINGS = [...LOCAL_SETTINGS, "coachConfig"];
/**
 * When the app was last started again. Every browser that opens the app compares this with the
 * one it remembers and, when they differ, forgets what it kept (board, sounds, the menu, a game in
 * progress): a phone used as a second screen starts afresh too, not only the browser that pressed the button.
 */
const STARTED = "startedAgain";

export async function startedAgainAt(): Promise<number> {
  const r = await db.$client.execute({ sql: "select value from settings where key = ?", args: [STARTED] });
  try {
    return Number((JSON.parse(String(r.rows[0]?.value ?? "{}")) as { at?: number }).at ?? 0) || 0;
  } catch {
    return 0;
  }
}
/** Settings that stay when your games stay: where the games come from. */
const WITH_GAMES = ["accounts", "autoSync"];

const stamp = () => new Date().toISOString().replace(/[:T]/g, "-").slice(0, 19);

/** A complete copy of the database beside it, in data/backups. Returns the file's path, or null when the database isn't a local file. */
export async function copyDatabase(label: string): Promise<string | null> {
  if (!DATABASE_URL.startsWith("file:")) return null;
  const dir = path.join(path.dirname(DATABASE_URL.slice(5)), "backups");
  mkdirSync(dir, { recursive: true });
  // A name not yet taken: two copies in the same second get "-2", "-3".
  const base = path.join(dir, `outpost-${label}-${stamp()}`).replace(/\\/g, "/");
  let file = `${base}.db`;
  for (let n = 2; existsSync(file); n++) file = `${base}-${n}.db`;
  await db.$client.execute(`vacuum into '${file.replace(/'/g, "''")}'`);
  return file;
}

/** What is held in memory about your games and training: emptied, so nothing of before is shown afterwards. */
function forgetCaches() {
  const g = globalThis as unknown as Record<string, unknown>;
  for (const name of ["__outpostFacts", "__outpostFitGames", "__outpostKept", "__outpostScores"]) {
    const v = g[name];
    if (v instanceof Map) v.clear();
  }
}

export async function startAgain(opts: {
  games: boolean;
  /** Also empty the engine's saved evaluations and the other caches, so that a first-install test is as slow and as empty as a real one. Not offered in Settings. */
  caches?: boolean;
}): Promise<{ backup: string | null; removed: Record<string, number> }> {
  const client = db.$client;
  const backup = await copyDatabase("before-start-again");
  const removed: Record<string, number> = {};
  const count = async (sql: string, args: string[] = []) => Number((await client.execute({ sql, args })).rows[0]?.n ?? 0);
  for (const t of ACTIVITY) removed[t] = await count(`select count(*) as n from ${t}`);
  const keep = opts.games ? KEPT_SETTINGS : [...KEPT_SETTINGS, ...WITH_GAMES];
  const marks = keep.map(() => "?").join(", ");
  removed.settings = await count(`select count(*) as n from settings where key not in (${marks})`, keep);
  if (opts.games) removed.games = await count("select count(*) as n from games");

  const statements: InStatement[] = [
    ...ACTIVITY.map((t) => ({ sql: `delete from ${t}`, args: [] })),
    { sql: `delete from settings where key not in (${marks})`, args: keep },
    opts.games
      ? { sql: "delete from games", args: [] }
      : // Your games stay, with their analysis. Your debrief answers go, and your latest hundred are turned into training again (the cards made from them went with the rest).
        { sql: "update games set debrief = null, follow_up = null, followed_up_at = case when id in (select id from games where player_color is not null order by played_at desc limit 100) then null else followed_up_at end", args: [] },
  ];
  if (!opts.games) statements.push({ sql: "delete from games where source = 'practice' or source_id like 'broadcast:%' or source_id like 'ref:%'", args: [] });
  if (opts.caches) for (const t of ["position_evals", "explorer_cache", "player_profiles", "player_aliases"]) statements.push({ sql: `delete from ${t}`, args: [] });
  const now = Date.now();
  statements.push({ sql: "insert or replace into settings (key, value, updated_at) values (?, ?, ?)", args: [STARTED, JSON.stringify({ at: now }), now] });
  // One transaction: either all of it goes or nothing changes.
  await client.batch(statements, "write");
  forgetCaches();
  return { backup, removed };
}
