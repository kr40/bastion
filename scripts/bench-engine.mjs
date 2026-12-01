// Times the database engine on real PGN files and records the result in engine/BENCHMARKS.md.
//
//   npm run engine:bench -- D:\Chess\Gigabase\part1.pgn D:\Chess\Gigabase\part2.pgn
//   npm run engine:bench -- --synthetic 1000000      (generates a test file first)
//
// The import goes to a temporary folder that is deleted afterwards; your databases are not touched.
import { spawnSync } from "node:child_process";
import { appendFileSync, existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const exe = path.join(root, "engine", "target", "release", process.platform === "win32" ? "bastion-engine.exe" : "bastion-engine");
const args = process.argv.slice(2);

const build = spawnSync(process.execPath, [path.join(root, "scripts", "build-engine.mjs"), "--strict"], { stdio: "inherit" });
if (build.status !== 0) process.exit(1);

const tmp = mkdtempSync(path.join(os.tmpdir(), "outpost-bench-"));
let files = args.filter((a) => !a.startsWith("--"));
let label = "your files";
const synthetic = args.indexOf("--synthetic");
if (synthetic >= 0) {
  const n = Number(args[synthetic + 1]) || 1_000_000;
  const file = path.join(tmp, "synthetic.pgn");
  console.log(`Writing ${n.toLocaleString("en-GB")} synthetic games…`);
  spawnSync(exe, ["gen", file, String(n), "7"], { stdio: "inherit" });
  files = [file];
  label = `${n.toLocaleString("en-GB")} synthetic games`;
}
if (!files.length || files.some((f) => !existsSync(f))) {
  console.error("Give one or more .pgn files, or --synthetic <games>.");
  process.exit(1);
}

console.log("Importing and timing searches…");
const r = spawnSync(exe, ["bench", path.join(tmp, "db"), ...files], { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"], maxBuffer: 1 << 24 });
rmSync(tmp, { recursive: true, force: true });
if (r.status !== 0) process.exit(1);
const b = JSON.parse(r.stdout);

const gb = (n) => `${(n / 1e9).toFixed(2)} GB`;
const lines = [
  `\n## ${new Date().toISOString().slice(0, 10)}: ${label}`,
  "",
  `${os.cpus().length} logical cores, ${b.workers} import workers, ${Math.round(os.totalmem() / 1e9)} GB RAM, ${os.platform()}.`,
  "",
  "| | |",
  "|---|---|",
  `| Games | ${b.games.toLocaleString("en-GB")} |`,
  `| PGN read | ${gb(b.pgnBytes)} |`,
  `| On disk | ${gb(b.diskBytes)} |`,
  `| Import, total | ${b.importSeconds} s (${b.gamesPerSecond.toLocaleString("en-GB")} games a second) |`,
  ...Object.entries(b.stageSeconds).map(([k, v]) => `| ${k} | ${v.toFixed(1)} s |`),
  "",
  "| Query | ms |",
  "|---|---|",
  ...b.queries.map((q) => `| ${q.query} | ${q.ms} |`),
  "",
];
const out = path.join(root, "engine", "BENCHMARKS.md");
if (!existsSync(out) || !readFileSync(out, "utf8").trim()) appendFileSync(out, "# Engine benchmarks\n\nRecorded with `npm run engine:bench`.\n");
appendFileSync(out, lines.join("\n"));
console.log(lines.join("\n"));
console.log(`Recorded in ${path.relative(root, out)}.`);
