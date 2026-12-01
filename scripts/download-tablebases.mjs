// Downloads Syzygy endgame tablebases into data/syzygy, so endgame answers work without the internet.
//
//   node scripts/download-tablebases.mjs --small   three and four pieces: about 4 MB
//   node scripts/download-tablebases.mjs           three, four and five pieces: about 940 MB
//   node scripts/download-tablebases.mjs --list    what would be downloaded, and its size
//
// The files come from the Lichess tablebase server (public domain data). Files already on disk with the
// right size are skipped, so an interrupted download can simply be run again.
import { createWriteStream, existsSync, mkdirSync, renameSync, statSync } from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

const BASE = "https://tablebase.lichess.ovh/tables/standard";
const FOLDERS = ["3-4-5-wdl", "3-4-5-dtz"];
const HEADERS = { "User-Agent": "Bastion/1.0 (+https://github.com/kr40/bastion)" };
const small = process.argv.includes("--small");
const listOnly = process.argv.includes("--list");
const out = path.resolve(process.env.OUTPOST_SYZYGY_DIR ?? "data/syzygy");

/** "KQvKR.rtbw" has four pieces: its capital letters. */
const pieces = (name) => name.replace(/\.rtb[wz]$/, "").replace(/[^A-Z]/g, "").length;

async function listing(folder) {
  const res = await fetch(`${BASE}/${folder}/`, { headers: HEADERS });
  if (!res.ok) throw new Error(`The file list for ${folder} didn't load (${res.status}).`);
  const html = await res.text();
  const files = [];
  for (const m of html.matchAll(/<a href="([A-Za-z]+\.rtb[wz])">[^<]+<\/a>\s+\S+\s+\S+\s+(\d+)/g)) files.push({ folder, name: m[1], size: Number(m[2]) });
  return files;
}

const all = (await Promise.all(FOLDERS.map(listing))).flat().filter((f) => (small ? pieces(f.name) <= 4 : true));
const total = all.reduce((n, f) => n + f.size, 0);
const mb = (n) => `${(n / 1_048_576).toFixed(n < 10_485_760 ? 1 : 0)} MB`;
console.log(`${all.length} files, ${mb(total)}, into ${out}`);
if (listOnly) process.exit(0);

mkdirSync(out, { recursive: true });
let done = 0;
let fetched = 0;
for (const f of all) {
  const target = path.join(out, f.name);
  if (existsSync(target) && statSync(target).size === f.size) {
    done += f.size;
    continue;
  }
  const res = await fetch(`${BASE}/${f.folder}/${f.name}`, { headers: HEADERS });
  if (!res.ok || !res.body) throw new Error(`${f.name} didn't download (${res.status}). Run the command again to carry on.`);
  // Written beside the target and renamed when complete, so a half-written file is never read as a table.
  const part = `${target}.part`;
  await pipeline(Readable.fromWeb(res.body), createWriteStream(part));
  if (statSync(part).size !== f.size) throw new Error(`${f.name} arrived incomplete. Run the command again to carry on.`);
  renameSync(part, target);
  done += f.size;
  fetched++;
  if (fetched % 10 === 0 || f.size > 20_000_000) console.log(`${mb(done)} of ${mb(total)}`);
}
console.log(`Done: ${fetched} downloaded, ${all.length - fetched} already there.`);
