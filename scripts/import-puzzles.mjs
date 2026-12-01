// Imports the Lichess puzzle database (CC0), all of it, into SQLite. PLAN.md 5.3, PLAN-4 phase 35.
//
// 1. Download https://database.lichess.org/lichess_db_puzzle.csv.zst (about 310 MB)
//    into data-src/puzzles/.
// 2. node scripts/import-puzzles.mjs [--keep] [--scan]
//
// Every puzzle in the file goes in (about 6.2 million; the database grows by about 1.6 GB).
// A puzzle already in the app is brought up to date, and none is removed, so your attempts and
// the puzzles waiting for another try keep pointing at theirs.
//
// Then the index is built (puzzle_index, puzzle_keys): every puzzle under each of its themes
// and under the opening it came from, in rating order, so that "a random fork near 1100" is one
// step and not a search through six million rows. The examples each lesson shows are chosen
// here too: for eight rising levels, the best-liked puzzle of the theme.
//
// The download is deleted afterwards unless --keep is given.
//   --scan   only counts: the themes and openings in the file. Nothing is written.
//
// CSV columns: PuzzleId,FEN,Moves,Rating,RatingDeviation,Popularity,NbPlays,Themes,GameUrl,OpeningTags
// The FEN is the position before the opponent's move; the first move is theirs.

import { createReadStream, existsSync, readFileSync, rmSync } from "node:fs";
import { createInterface } from "node:readline";
import { createZstdDecompress } from "node:zlib";
import { createClient } from "@libsql/client";

const FILE = "data-src/puzzles/lichess_db_puzzle.csv.zst";
const args = process.argv.slice(2);
const KEEP = args.includes("--keep");
const SCAN = args.includes("--scan");
/** The levels a lesson's examples climb through, and how far from each a puzzle may be. */
const LESSON_RATINGS = [550, 700, 850, 1000, 1150, 1300, 1500, 1700];
const LESSON_SPREAD = 75;
/** A lesson's example must be one players liked and many have solved, with a settled rating. */
const lessonWorthy = (r) => r.rd <= 90 && r.popularity >= 80 && r.plays >= 150;

if (!existsSync(FILE)) {
  console.error(`Missing ${FILE}. Download it from https://database.lichess.org/ first.`);
  process.exit(1);
}

const THEMES = JSON.parse(readFileSync(new URL("../src/lib/training/themes.json", import.meta.url), "utf8"));
const KNOWN = new Set(THEMES.map((t) => t.key));

/** Every puzzle in the file, one at a time. */
async function* rows() {
  const lines = createInterface({ input: createReadStream(FILE).pipe(createZstdDecompress()), crlfDelay: Infinity });
  let header = true;
  let n = 0;
  for await (const line of lines) {
    if (header) {
      header = false;
      continue;
    }
    if (++n % 1_000_000 === 0) console.log(`  ${n / 1e6}M rows read`);
    const f = line.split(",");
    if (f.length < 8 || !f[0]) continue;
    yield { id: f[0], fen: f[1], moves: f[2], rating: Number(f[3]), rd: Number(f[4]), popularity: Number(f[5]), plays: Number(f[6]), themes: f[7] ? f[7].split(" ") : [], openingTags: f[9] || null };
  }
}

if (SCAN) {
  const themeCount = new Map();
  const openingCount = new Map();
  let total = 0;
  for await (const r of rows()) {
    total++;
    for (const t of r.themes) themeCount.set(t, (themeCount.get(t) ?? 0) + 1);
    if (r.openingTags) {
      const family = r.openingTags.split(" ")[0];
      openingCount.set(family, (openingCount.get(family) ?? 0) + 1);
    }
  }
  console.log(`${total.toLocaleString()} puzzles in the file.`);
  console.log("\nThemes in the file (those the app has a page for are marked *):");
  for (const [t, n] of [...themeCount.entries()].sort((a, b) => b[1] - a[1])) console.log(`  ${KNOWN.has(t) ? "*" : " "} ${t.padEnd(22)} ${n.toLocaleString()}`);
  console.log(`\nThemes the app lists that the file doesn't have: ${[...KNOWN].filter((k) => !themeCount.has(k)).join(", ") || "none"}`);
  const fams = [...openingCount.entries()].sort((a, b) => b[1] - a[1]);
  console.log(`\n${fams.length} opening families. The largest:`);
  for (const [o, n] of fams.slice(0, 30)) console.log(`    ${o.padEnd(34)} ${n.toLocaleString()}`);
  process.exit(0);
}

const defaultDb = existsSync("./data/bastion.db") ? "file:./data/bastion.db" : "file:./data/outpost.db";
const db = createClient({ url: process.env.DATABASE_URL ?? defaultDb });
await db.execute("PRAGMA busy_timeout = 60000");
const started = Date.now();
const secs = () => `${Math.round((Date.now() - started) / 1000)}s`;

// ---- The puzzles -----------------------------------------------------------------------------------
// The index on (rating, id) is rebuilt at the end: filling it row by row in no order is slow.
await db.execute("drop index if exists puzzles_rating_id");

/** Each key ("fork", "o:Italian_Game", "v:Italian_Game Italian_Game_Giuoco_Piano") gets a number, in the order it is first met. */
const keyIds = new Map();
const keyCount = [];
const keyOf = (k) => {
  let id = keyIds.get(k);
  if (id === undefined) {
    id = keyIds.size + 1;
    keyIds.set(k, id);
    keyCount[id] = 0;
  }
  return id;
};
/** One number for each (key, rating, puzzle): sorting them gives the order the index is stored in. */
const KEY = 2 ** 36;
const RATING = 2 ** 23;
let entries = new Float64Array(8_000_000);
let entryCount = 0;
const addEntry = (key, rating, idx) => {
  if (entryCount === entries.length) {
    const bigger = new Float64Array(entries.length * 2);
    bigger.set(entries);
    entries = bigger;
  }
  entries[entryCount++] = key * KEY + rating * RATING + idx;
  keyCount[key]++;
};
const ids = [];
let oddIds = 0;
/** theme -> for each lesson level, the best puzzle met so far. */
const lessonBest = new Map();
const better = (a, b) => !b || a.popularity > b.popularity || (a.popularity === b.popularity && (a.plays > b.plays || (a.plays === b.plays && a.id < b.id)));

const UPSERT_COLS = "(id, fen, moves, rating, rd, popularity, plays, themes, opening_tags)";
const UPSERT_TAIL =
  " on conflict(id) do update set fen = excluded.fen, moves = excluded.moves, rating = excluded.rating, rd = excluded.rd, popularity = excluded.popularity, plays = excluded.plays, themes = excluded.themes, opening_tags = excluded.opening_tags";
const PER_STATEMENT = 500;
const PER_BATCH = 10;
let pending = [];
let statements = [];
const flushStatement = () => {
  if (!pending.length) return;
  statements.push({
    sql: `insert into puzzles ${UPSERT_COLS} values ${pending.map(() => "(?,?,?,?,?,?,?,?,?)").join(",")}${UPSERT_TAIL}`,
    args: pending.flatMap((r) => [r.id, r.fen, r.moves, r.rating, r.rd, r.popularity, r.plays, ` ${r.themes.join(" ")} `, r.openingTags]),
  });
  pending = [];
};
const flushBatch = async () => {
  flushStatement();
  if (!statements.length) return;
  await db.batch(statements, "write");
  statements = [];
};

console.log("Reading the file and writing the puzzles");
for await (const r of rows()) {
  if (!Number.isFinite(r.rating) || r.rating < 0 || r.rating >= 8192) continue;
  const idx = ids.length;
  ids.push(r.id);
  if (!/^[0-9A-Za-z]{5}$/.test(r.id)) oddIds++;
  for (const t of r.themes) {
    addEntry(keyOf(t), r.rating, idx);
    if (KNOWN.has(t) && lessonWorthy(r)) {
      for (let level = 0; level < LESSON_RATINGS.length; level++) {
        const target = LESSON_RATINGS[level];
        if (r.rating < target - LESSON_SPREAD || r.rating >= target + LESSON_SPREAD) continue;
        let best = lessonBest.get(t);
        if (!best) lessonBest.set(t, (best = []));
        if (better(r, best[level])) best[level] = { id: r.id, popularity: r.popularity, plays: r.plays };
      }
    }
  }
  if (r.openingTags) {
    // "Italian_Game Italian_Game_Giuoco_Piano": the family, then the variation.
    const [family, variation] = r.openingTags.split(" ");
    addEntry(keyOf(`o:${family}`), r.rating, idx);
    // A variation's key carries its family, since one family's name can begin another's.
    if (variation && variation !== family) addEntry(keyOf(`v:${family} ${variation}`), r.rating, idx);
  }
  pending.push(r);
  if (pending.length === PER_STATEMENT) {
    flushStatement();
    if (statements.length === PER_BATCH) await flushBatch();
  }
}
await flushBatch();
console.log(`${ids.length.toLocaleString()} puzzles written (${secs()}).`);
if (ids.length >= RATING) throw new Error("More puzzles than the index numbering allows; raise RATING in this script.");

console.log("Indexing by rating");
await db.execute("create index if not exists puzzles_rating_id on puzzles (rating, id)");
console.log(`  done (${secs()}).`);

// ---- The index -------------------------------------------------------------------------------------
console.log(`Building the index: ${entryCount.toLocaleString()} entries under ${keyIds.size.toLocaleString()} themes and openings`);
const sorted = entries.subarray(0, entryCount).sort();
await db.batch(["delete from puzzle_index", "delete from puzzle_keys"], "write");
const ROWS = 2000;
let batch = [];
for (let i = 0; i < entryCount; i += ROWS) {
  const end = Math.min(entryCount, i + ROWS);
  const a = [];
  for (let j = i; j < end; j++) {
    const v = sorted[j];
    const key = Math.floor(v / KEY);
    const rest = v - key * KEY;
    const rating = Math.floor(rest / RATING);
    a.push(key, rating, ids[rest - rating * RATING]);
  }
  batch.push({ sql: `insert into puzzle_index (key, rating, puzzle_id) values ${"(?,?,?),".repeat(end - i).slice(0, -1)}`, args: a });
  if (batch.length === 10) {
    await db.batch(batch, "write");
    batch = [];
    if ((i / ROWS) % 1000 === 990) console.log(`  ${Math.round((100 * i) / entryCount)}%`);
  }
}
if (batch.length) await db.batch(batch, "write");
console.log(`  done (${secs()}).`);

const keyRows = [{ sql: "insert into puzzle_keys (id, key, puzzles, lesson) values (0, '*', ?, null)", args: [ids.length] }];
for (const [key, id] of keyIds) {
  const best = lessonBest.get(key);
  keyRows.push({
    sql: "insert into puzzle_keys (id, key, puzzles, lesson) values (?, ?, ?, ?)",
    args: [id, key, keyCount[id], best ? JSON.stringify(best.filter(Boolean).map((b) => b.id)) : null],
  });
}
for (let i = 0; i < keyRows.length; i += 500) await db.batch(keyRows.slice(i, i + 500), "write");

const count = (await db.execute("select count(*) as n from puzzles")).rows[0].n;
await db.execute({
  sql: "insert into settings (key, value, updated_at) values ('puzzlesImportedAt', ?, ?) on conflict(key) do update set value = excluded.value, updated_at = excluded.updated_at",
  args: [JSON.stringify(new Date().toISOString()), Date.now()],
});
console.log(`Done in ${secs()}: ${Number(count).toLocaleString()} puzzles in the app.`);
console.log("Puzzles for each theme the app has a page for:");
for (const t of THEMES) console.log(`  ${t.key.padEnd(22)} ${(keyCount[keyIds.get(t.key)] ?? 0).toLocaleString()}`);
const unknown = [...keyIds.keys()].filter((k) => !/^[ov]:/.test(k) && !KNOWN.has(k));
console.log(`Themes in the file the app has no page for: ${unknown.map((k) => `${k} (${keyCount[keyIds.get(k)].toLocaleString()})`).join(", ") || "none"}`);
console.log(`Openings: ${[...keyIds.keys()].filter((k) => k.startsWith("o:")).length.toLocaleString()} families, ${[...keyIds.keys()].filter((k) => k.startsWith("v:")).length.toLocaleString()} variations.`);
console.log(`Ids that are not five letters or digits: ${oddIds.toLocaleString()}`);
if (!KEEP) {
  rmSync(FILE);
  console.log(`Deleted ${FILE}.`);
}
