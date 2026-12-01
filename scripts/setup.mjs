#!/usr/bin/env node
// Bastion setup for a new machine.
//
//   npm run setup                 check tools, install packages, build the database engine, prepare the data folder
//   npm run setup -- --stockfish  also add the full Stockfish 19 that ships with Bastion as an engine on this computer
//   npm run setup -- --book C:\Books\book.bin   also add a Polyglot opening book
//
// Nothing is downloaded except the npm packages in package.json. Rust, if
// missing, is left for you to install (the script says how).

import { execSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, statSync, statfsSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
process.chdir(root);
const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const option = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const win = process.platform === "win32";

let failed = false;
const ok = (msg) => console.log(`  ✓ ${msg}`);
const warn = (msg) => console.log(`  ! ${msg}`);
const fail = (msg) => {
  failed = true;
  console.log(`  ✗ ${msg}`);
};
const step = (msg) => console.log(`\n${msg}`);
const run = (cmd, argv) => spawnSync(cmd, argv, { stdio: "inherit", shell: win }).status === 0;
const version = (cmd) => {
  try {
    return execSync(`${cmd} --version`, { stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
  } catch {
    return null;
  }
};

console.log("Bastion setup");

step("1. Tools");
const [major] = process.versions.node.split(".").map(Number);
if (major >= 22) ok(`Node ${process.versions.node}`);
else fail(`Node ${process.versions.node} is too old: install Node 22 or newer from https://nodejs.org and run this again.`);
const cargo = version("cargo");
if (cargo) ok(cargo);
else {
  fail("Rust isn't installed. The database engine is written in Rust, so it's needed once, to build it.");
  console.log(win ? "    Install it with:  winget install Rustlang.Rustup   (or from https://rustup.rs), then open a new terminal and run setup again." : "    Install it from https://rustup.rs, then open a new terminal and run setup again.");
}
if (failed) process.exit(1);

step("2. Packages");
if (existsSync("node_modules/next/package.json")) ok("Already installed");
else if (run("npm", ["install"])) ok("Installed");
else {
  fail("npm install didn't finish. Check the messages above.");
  process.exit(1);
}

step("3. Database engine");
if (run("node", ["scripts/build-engine.mjs", "--strict"])) ok("Built");
else {
  fail("The engine didn't build. Check the messages above; `rustup update` fixes most problems.");
  process.exit(1);
}

step("4. Data folder");
mkdirSync("data", { recursive: true });
if (run("node", ["scripts/copy-engine.mjs"]) && run("node", ["scripts/migrate.mjs"])) ok("Ready: data/bastion.db");
else {
  fail("Couldn't prepare the data folder.");
  process.exit(1);
}
try {
  const fs = statfsSync(path.join(root, "data"));
  const free = (fs.bavail * fs.bsize) / 1e9;
  if (free < 20) warn(`Only ${free.toFixed(0)} GB free on this drive. A full Gigabase import needs about 15 GB; set BASTION_REFDB_DIR to a folder on a bigger drive.`);
  else ok(`${free.toFixed(0)} GB free for reference databases`);
} catch {}

async function saveSetting(key, update) {
  const { createClient } = await import("@libsql/client");
  const client = createClient({ url: process.env.DATABASE_URL ?? "file:./data/bastion.db" });
  const row = await client.execute({ sql: "select value from settings where key = ?", args: [key] });
  const current = row.rows[0] ? JSON.parse(String(row.rows[0].value)) : null;
  const next = update(current);
  await client.execute({
    sql: "insert into settings (key, value, updated_at) values (?, ?, ?) on conflict (key) do update set value = excluded.value, updated_at = excluded.updated_at",
    args: [key, JSON.stringify(next), Date.now()],
  });
  client.close();
}

if (flag("--stockfish")) {
  step("5. Stockfish on this computer");
  const file = path.join(root, "node_modules", "stockfish", "bin", "stockfish-19-single.js");
  if (!existsSync(file)) fail("The bundled Stockfish isn't in node_modules.");
  else {
    await saveSetting("engines", (s) => {
      const settings = s ?? { active: "browser", servers: [], locals: [] };
      settings.locals ??= [];
      if (!settings.locals.some((l) => l.path === file)) settings.locals.push({ id: "loc-stockfish19", name: "Stockfish 19", path: file, depth: 24 });
      settings.active = settings.locals.find((l) => l.path === file).id;
      return settings;
    });
    ok("Added Stockfish 19 (full strength) and made it the engine in use");
  }
}

const book = option("--book");
if (book) {
  step("6. Opening book");
  const file = path.resolve(book);
  let size = 0;
  try {
    size = statSync(file).size;
  } catch {}
  if (!size || size % 16 !== 0) fail(`${file} isn't a Polyglot book.`);
  else {
    await saveSetting("books", (s) => {
      const settings = s ?? { books: [], practice: null };
      if (!settings.books.some((b) => b.path === file)) settings.books.push({ id: `bk-setup${settings.books.length}`, name: path.basename(file, ".bin"), path: file });
      settings.practice ??= settings.books.find((b) => b.path === file).id;
      return settings;
    });
    ok(`Added ${path.basename(file)} (${(size / 16).toLocaleString()} moves)`);
  }
}

console.log(`
Done${failed ? ", with problems above" : ""}. Next:

  npm run build      (once, and after updates)
  npm start          then open http://localhost:3000

To load a reference database such as Lumbra's Gigabase: download the PGN
versions, extract them with 7-Zip, then in Bastion go to Games, Databases,
Add a database, and give the path of each .pgn file. The guides are at
http://localhost:3000/help.
`);
process.exit(failed ? 1 : 0);
