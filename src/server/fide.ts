import "server-only";
import { mkdirSync } from "node:fs";
import { inflateRawSync } from "node:zlib";
import path from "node:path";
import { type Client, createClient } from "@libsql/client";
import { dataPath } from "./paths";

/**
 * FIDE's monthly rating list (every rated player: name, federation, title,
 * standard, rapid and blitz ratings, birth year), downloaded when you ask and
 * kept in its own file, data/fide.db, so your own database stays small.
 */

export const FIDE_URL = "https://ratings.fide.com/download/players_list.zip";
const FILE = dataPath("fide.db");

export interface FidePlayer {
  id: number;
  name: string;
  fed: string | null;
  sex: string | null;
  title: string | null;
  standard: number | null;
  rapid: number | null;
  blitz: number | null;
  birth: number | null;
}

const gFide = globalThis as unknown as { __outpostFideClient?: Client };
function db(): Client {
  if (!gFide.__outpostFideClient) {
    mkdirSync(path.dirname(FILE), { recursive: true });
    const c = createClient({ url: `file:${FILE.replace(/\\/g, "/")}` });
    void (async () => {
      try {
        await c.execute("PRAGMA busy_timeout = 15000");
        await c.execute("PRAGMA journal_mode = WAL");
      } catch {}
    })();
    gFide.__outpostFideClient = c;
  }
  return gFide.__outpostFideClient;
}

/** The one text file inside a zip archive (FIDE's download has exactly one). */
export function unzipFirstText(zip: Buffer): Buffer {
  // End of central directory: the last 22+ bytes, signature 0x06054b50.
  let eocd = -1;
  for (let i = zip.length - 22; i >= Math.max(0, zip.length - 65_557); i--) {
    if (zip.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("The download isn't a zip file.");
  const entries = zip.readUInt16LE(eocd + 10);
  let at = zip.readUInt32LE(eocd + 16);
  for (let n = 0; n < entries; n++) {
    if (zip.readUInt32LE(at) !== 0x02014b50) break;
    const method = zip.readUInt16LE(at + 10);
    const compressed = zip.readUInt32LE(at + 20);
    const nameLen = zip.readUInt16LE(at + 28);
    const extraLen = zip.readUInt16LE(at + 30);
    const commentLen = zip.readUInt16LE(at + 32);
    const local = zip.readUInt32LE(at + 42);
    const name = zip.subarray(at + 46, at + 46 + nameLen).toString("utf8");
    at += 46 + nameLen + extraLen + commentLen;
    if (!/\.txt$/i.test(name)) continue;
    const dataAt = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
    const data = zip.subarray(dataAt, dataAt + compressed);
    if (method === 0) return Buffer.from(data);
    if (method === 8) return inflateRawSync(data);
    throw new Error(`Unsupported zip compression (${method}).`);
  }
  throw new Error("No player list was found in the download.");
}

const LABELS = ["ID Number", "Name", "Fed", "Sex", "Tit", "WTit", "OTit", "FOA", "SRtng", "SGm", "SK", "RRtng", "RGm", "Rk", "BRtng", "BGm", "BK", "B-day", "Flag"];

/** Reads FIDE's fixed-width TXT list; column positions come from the header line. */
export function parseFideList(text: string): FidePlayer[] {
  const lines = text.split(/\r?\n/);
  const header = lines[0] ?? "";
  const starts: Record<string, number> = {};
  let from = 0;
  for (const label of LABELS) {
    const re = new RegExp(`(^|\\s)${label.replace("-", "\\-")}(\\s|$)`, "g");
    re.lastIndex = from;
    const m = re.exec(header);
    if (!m) continue;
    const pos = m.index + m[1].length;
    starts[label] = pos;
    from = pos + label.length;
  }
  if (starts.Name === undefined || starts.Fed === undefined) throw new Error("The player list's columns weren't recognized.");
  const order = LABELS.filter((l) => starts[l] !== undefined);
  const field = (line: string, label: string) => {
    const i = order.indexOf(label);
    if (i < 0) return "";
    const end = i + 1 < order.length ? starts[order[i + 1]] : undefined;
    return line.slice(starts[label], end).trim();
  };
  const num = (s: string) => {
    const n = Number(s);
    return s && Number.isFinite(n) && n > 0 ? n : null;
  };
  const out: FidePlayer[] = [];
  for (let k = 1; k < lines.length; k++) {
    const line = lines[k];
    if (line.length < 20) continue;
    const id = num(line.slice(0, starts.Name).trim());
    const name = field(line, "Name");
    if (!id || !name) continue;
    out.push({
      id,
      name,
      fed: field(line, "Fed") || null,
      sex: field(line, "Sex") || null,
      title: field(line, "Tit") || field(line, "WTit") || null,
      standard: num(field(line, "SRtng")),
      rapid: num(field(line, "RRtng")),
      blitz: num(field(line, "BRtng")),
      birth: num(field(line, "B-day")),
    });
  }
  return out;
}

export type FideJob = { stage: "idle" | "downloading" | "reading" | "saving" | "done" | "error"; done: number; total: number; error?: string };
const g = globalThis as unknown as { __outpostFide?: FideJob };
const job = (): FideJob => (g.__outpostFide ??= { stage: "idle", done: 0, total: 0 });

export async function fideStatus(): Promise<{ players: number; updatedAt: number | null; job: FideJob }> {
  try {
    const r = await db().execute("select (select count(*) from fide) as n, (select value from meta where key = 'updated') as at");
    return { players: Number(r.rows[0].n), updatedAt: r.rows[0].at ? Number(r.rows[0].at) : null, job: job() };
  } catch {
    return { players: 0, updatedAt: null, job: job() };
  }
}

/** Downloads FIDE's list and replaces the stored one. Runs in the background; progress via fideStatus(). */
export function startFideDownload(): FideJob {
  const j = job();
  if (j.stage === "downloading" || j.stage === "reading" || j.stage === "saving") return j;
  Object.assign(j, { stage: "downloading", done: 0, total: 0, error: undefined });
  void (async () => {
    try {
      const res = await fetch(FIDE_URL, { headers: { "user-agent": "Bastion chess study app" } });
      if (!res.ok || !res.body) throw new Error(`FIDE's server answered ${res.status}.`);
      j.total = Number(res.headers.get("content-length") ?? 0);
      const chunks: Uint8Array[] = [];
      const reader = res.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        j.done += value.length;
      }
      j.stage = "reading";
      const players = parseFideList(unzipFirstText(Buffer.concat(chunks)).toString("latin1"));
      j.stage = "saving";
      j.done = 0;
      j.total = players.length;
      await savePlayers(players, (n) => (j.done = n));
      j.stage = "done";
    } catch (e) {
      j.stage = "error";
      j.error = (e as Error).message;
    }
  })();
  return j;
}

export async function savePlayers(players: FidePlayer[], progress?: (n: number) => void) {
  const c = db();
  await c.batch(
    [
      "create table if not exists meta (key text primary key, value integer)",
      "drop table if exists fide_new",
      "create table fide_new (id integer primary key, name text not null, fed text, sex text, title text, standard integer, rapid integer, blitz integer, birth integer)",
    ],
    "write",
  );
  for (let i = 0; i < players.length; i += 5000) {
    await c.batch(
      players.slice(i, i + 5000).map((p) => ({ sql: "insert or replace into fide_new values (?, ?, ?, ?, ?, ?, ?, ?, ?)", args: [p.id, p.name, p.fed, p.sex, p.title, p.standard, p.rapid, p.blitz, p.birth] })),
      "write",
    );
    progress?.(Math.min(players.length, i + 5000));
  }
  await c.batch(
    [
      "create index fide_new_name on fide_new(name collate nocase)",
      "drop table if exists fide",
      "alter table fide_new rename to fide",
      { sql: "insert into meta (key, value) values ('updated', ?) on conflict (key) do update set value = excluded.value", args: [Date.now()] },
    ],
    "write",
  );
}

export async function fideById(id: number): Promise<FidePlayer | null> {
  try {
    const r = await db().execute({ sql: "select * from fide where id = ?", args: [id] });
    return (r.rows[0] as unknown as FidePlayer) ?? null;
  } catch {
    return null;
  }
}

/** "Carlsen,Magnus" and "carlsen, magnus" are the same name. */
const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9,]+/g, " ")
    .replace(/\s*,\s*/g, ", ")
    .trim();

/**
 * Finds a player in FIDE's list from a name as written in a PGN ("Surname, First" or "Surname, F.").
 * Exact matches first; with several, the one whose rating is nearest the peak seen in the games.
 */
export async function matchFide(name: string, peak: number | null): Promise<{ player: FidePlayer; match: "exact" | "likely"; candidates: FidePlayer[] } | null> {
  let rows: FidePlayer[];
  try {
    const exact = await db().execute({ sql: "select * from fide where name = ? collate nocase limit 20", args: [name.trim()] });
    rows = exact.rows as unknown as FidePlayer[];
    if (rows.length === 0) {
      // "Carlsen, M." or "Carlsen M": the surname and the first initial.
      const [surname, first = ""] = name.split(/,\s*|\s+/, 2);
      if (!surname) return null;
      const like = await db().execute({ sql: "select * from fide where name like ? limit 200", args: [`${surname}%`] });
      const initial = norm(first).charAt(0);
      rows = (like.rows as unknown as FidePlayer[]).filter((p) => {
        const [s, f = ""] = norm(p.name).split(", ");
        return s === norm(surname) && (!initial || norm(f).startsWith(initial));
      });
    }
  } catch {
    return null;
  }
  if (rows.length === 0) return null;
  const nearest = [...rows].sort((a, b) => Math.abs((a.standard ?? 0) - (peak ?? 2000)) - Math.abs((b.standard ?? 0) - (peak ?? 2000)));
  const exactName = rows.filter((r) => norm(r.name) === norm(name));
  if (exactName.length === 1) return { player: exactName[0], match: "exact", candidates: rows.slice(0, 10) };
  return { player: nearest[0], match: "likely", candidates: nearest.slice(0, 10) };
}
