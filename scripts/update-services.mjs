#!/usr/bin/env node
/**
 * Terminal CLI for Bastion's update services (for SSH / headless server management).
 * Talks to the running Bastion server on localhost so UI and terminal share the exact same state.
 *
 * Usage:
 *   npm run updates                                    # Show status of all services
 *   npm run updates -- status                          # Force re-check all services
 *   npm run updates -- update stockfish                # Download, verify, and activate latest Stockfish
 *   npm run updates -- update maia3                    # Pull latest CSSLab/maia3 and reload worker
 *   npm run updates -- update puzzles                  # Download & import latest Lichess puzzles
 *   npm run updates -- update all                      # Auto-update every eligible outdated service
 *   npm run updates -- gigabase otb /path/to/file.7z   # Extract & import Lumbra's Gigabase OTB archive
 *   npm run updates -- gigabase online /path/to/file   # Extract & import Lumbra's Gigabase Online archive
 *   npm run updates -- deploy                          # Pull, rebuild, and restart Bastion from GitHub
 */
import { execFileSync } from "node:child_process";
import path from "node:path";

const BASE = (process.env.BASTION_URL ?? "http://127.0.0.1:3000").replace(/\/+$/, "");
const ORIGIN = new URL(BASE).origin;

async function api(pathname, opts = {}) {
  const headers = { origin: ORIGIN, ...(opts.body ? { "content-type": "application/json" } : {}) };
  const res = await fetch(`${BASE}${pathname}`, {
    method: opts.method ?? "GET",
    headers,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
  return data;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function showStatus(force = true) {
  const report = await api(force ? "/api/updates?force=1" : "/api/updates");
  console.log(`\nBastion Service Updates (checked ${report.checkedAt})\n`);
  for (const item of report.items) {
    const tag =
      item.status === "update-available"
        ? "[UPDATE AVAILABLE]"
        : item.status === "up-to-date"
          ? "[up to date]"
          : item.status === "not-installed"
            ? "[not installed]"
            : "[unknown]";
    console.log(`  ${item.name.padEnd(36)} ${tag}`);
    console.log(`    Installed: ${item.installed ?? "None"}  |  Latest: ${item.latest ?? "Unknown"}`);
    if (item.status === "update-available" && item.instructions) {
      console.log(`    Note: ${item.instructions}`);
    }
  }
  console.log("");
}

async function runUpdate(rawTarget) {
  const target = rawTarget === "puzzles" ? "lichess-puzzles" : rawTarget;
  if (!["stockfish", "maia3", "lichess-puzzles", "all"].includes(target)) {
    throw new Error(`Unknown target "${rawTarget}". Use: stockfish, maia3, puzzles, or all.`);
  }
  const start = await api("/api/updates", { method: "POST", body: { action: "update", target } });
  let lastMsg = "";
  if (start.job?.state === "done") {
    console.log(start.job.message);
    return;
  }
  while (true) {
    const data = await api("/api/updates");
    const job = data.job;
    if (!job) break;
    if (job.message && job.message !== lastMsg) {
      lastMsg = job.message;
      console.log(`[${String(job.progress).padStart(3)}%] ${job.message}`);
    }
    if (job.state !== "running") {
      if (job.state === "error") throw new Error(job.error ?? job.message ?? "Update failed.");
      if (job.state === "cancelled") throw new Error("Update cancelled.");
      console.log(`\nDone: ${job.message}`);
      return;
    }
    await sleep(1500);
  }
}

async function runGigabase(kind, rawPath) {
  if (kind !== "otb" && kind !== "online") {
    throw new Error(`Usage: npm run updates -- gigabase <otb|online> <path-to-.7z-or-.pgn>`);
  }
  if (!rawPath) throw new Error("Provide the path to the downloaded .7z, .zip, or .pgn file.");
  const filePath = path.resolve(rawPath);
  await api("/api/databases/gigabase", { method: "POST", body: { action: "start", kind, filePath } });
  console.log(`Started Lumbra's Gigabase (${kind.toUpperCase()}) extraction & import from ${filePath}`);
  console.log("Track progress in Bastion (/games/databases) or with `npm run updates -- status`.");
  console.log("Nothing is deleted until you confirm cleanup in the Bastion UI once the import finishes.");
}

function runDeploy() {
  if (process.platform === "linux") {
    execFileSync("sudo", ["systemctl", "start", "bastion-update.service"], { stdio: "inherit" });
    execFileSync("journalctl", ["-u", "bastion-update.service", "-n", "15", "--no-pager"], { stdio: "inherit" });
    return;
  }
  execFileSync("git", ["pull", "--ff-only"], { stdio: "inherit" });
  execFileSync("npm", ["run", "build"], { stdio: "inherit", shell: true });
}

const [cmd = "status", arg1, arg2] = process.argv.slice(2);

try {
  if (cmd === "status") await showStatus(true);
  else if (cmd === "update") await runUpdate(arg1 ?? "all");
  else if (cmd === "gigabase") await runGigabase(arg1, arg2);
  else if (cmd === "deploy") runDeploy();
  else {
    console.log("Usage:");
    console.log("  npm run updates                                    # Check all services");
    console.log("  npm run updates -- update <stockfish|maia3|puzzles|all>");
    console.log("  npm run updates -- gigabase <otb|online> <path>");
    console.log("  npm run updates -- deploy");
    process.exit(1);
  }
} catch (e) {
  console.error(`Error: ${e.message}`);
  process.exit(1);
}
