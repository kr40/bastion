// Builds the Rust database engine (engine/) in release mode. Run by `npm run dev`
// and `npm run build`; a no-op in about a second when nothing changed.
// Without Rust installed the app still runs, only reference databases are off.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const manifest = path.join(root, "engine", "Cargo.toml");
const strict = process.argv.includes("--strict");

const cargo = spawnSync("cargo", ["--version"], { encoding: "utf8" });
if (cargo.status !== 0) {
  const msg = "Rust is not installed, so the database engine was not built. Reference databases stay off until it is. Install Rust from https://rustup.rs and run `npm run engine:build`.";
  if (strict) {
    console.error(msg);
    process.exit(1);
  }
  console.warn(`\n[engine] ${msg}\n`);
  process.exit(0);
}

const r = spawnSync("cargo", ["build", "--release", "--manifest-path", manifest], { stdio: "inherit" });
if (r.status !== 0) {
  console.error("[engine] The database engine failed to build (see above).");
  process.exit(strict ? 1 : 0);
}
const exe = path.join(root, "engine", "target", "release", process.platform === "win32" ? "bastion-engine.exe" : "bastion-engine");
if (!existsSync(exe)) console.warn(`[engine] Built, but ${exe} is missing.`);
