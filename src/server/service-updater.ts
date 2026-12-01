import "server-only";
import { type ChildProcess, execFile, spawn } from "node:child_process";
import { chmodSync, createWriteStream, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { promisify } from "node:util";
import { DEFAULT_ENGINE_SETTINGS, validateEngineSettings } from "@/lib/engine/config";
import { parseStockfishVersion, pickStockfishAsset } from "@/lib/updates/versions";
import { findSevenZip } from "@/server/gigabase";
import { probeEngine, stopAllLocalBridges } from "@/server/local-engines";
import { getMaiaSettings, stopMaia } from "@/server/maia";
import { dataPath } from "@/server/paths";
import { deleteSetting, getSetting, setSetting } from "@/server/settings";
import { checkAllUpdates } from "@/server/updates";

const execFileAsync = promisify(execFile);
const UA = "Bastion/1.0 (+https://github.com/kr40/bastion)";

export type AutoUpdateTarget = "stockfish" | "maia3" | "lichess-puzzles" | "all";

export interface ServiceUpdateJob {
  state: "idle" | "running" | "done" | "error" | "cancelled";
  target?: AutoUpdateTarget;
  current?: "stockfish" | "maia3" | "lichess-puzzles";
  progress: number;
  message: string;
  results: { target: string; ok: boolean; message: string }[];
  error?: string;
  startedAt?: string;
  finishedAt?: string;
}

interface GlobalUpdateRuntime {
  job: ServiceUpdateJob;
  child: ChildProcess | null;
  abort: AbortController | null;
}

const g = globalThis as unknown as { __bastionServiceUpdater?: GlobalUpdateRuntime };

function runtime(): GlobalUpdateRuntime {
  return (g.__bastionServiceUpdater ??= {
    job: { state: "idle", progress: 0, message: "", results: [] },
    child: null,
    abort: null,
  });
}

export function getServiceUpdateJob(): ServiceUpdateJob {
  return runtime().job;
}

/** Streams an HTTP download to disk with progress updates and atomic .part rename. */
async function downloadToFile(url: string, destPath: string, onProgress: (pct: number, loaded: number, total: number) => void, signal: AbortSignal): Promise<void> {
  mkdirSync(path.dirname(destPath), { recursive: true });
  const partPath = `${destPath}.part`;
  const res = await fetch(url, { headers: { "User-Agent": UA }, signal, redirect: "follow" });
  if (!res.ok || !res.body) throw new Error(`Download failed (HTTP ${res.status}).`);
  const total = Number(res.headers.get("content-length") ?? 0);
  let loaded = 0;

  const reader = res.body.getReader();
  const nodeReadable = new Readable({
    async read() {
      try {
        const { done, value } = await reader.read();
        if (done) {
          this.push(null);
          return;
        }
        loaded += value.byteLength;
        const pct = total > 0 ? Math.min(99, Math.round((loaded / total) * 100)) : 0;
        onProgress(pct, loaded, total);
        this.push(Buffer.from(value));
      } catch (e) {
        this.destroy(e as Error);
      }
    },
  });

  try {
    await pipeline(nodeReadable, createWriteStream(partPath));
    renameSync(partPath, destPath);
  } catch (e) {
    try {
      rmSync(partPath, { force: true });
    } catch {}
    throw e;
  }
}

/** Extracts a .tar.gz, .tar, or .zip archive into outDir cross-platform. */
async function extractReleaseArchive(archivePath: string, outDir: string): Promise<void> {
  mkdirSync(outDir, { recursive: true });
  const lower = archivePath.toLowerCase();
  if (lower.endsWith(".tar.gz") || lower.endsWith(".tgz")) {
    await execFileAsync("tar", ["-xzf", archivePath, "-C", outDir], { timeout: 120_000, windowsHide: true });
    return;
  }
  if (lower.endsWith(".tar")) {
    await execFileAsync("tar", ["-xf", archivePath, "-C", outDir], { timeout: 120_000, windowsHide: true });
    return;
  }
  if (lower.endsWith(".zip")) {
    const sevenZip = findSevenZip();
    if (sevenZip) {
      await execFileAsync(sevenZip, ["x", "-y", `-o${outDir}`, archivePath], { timeout: 120_000, windowsHide: true });
      return;
    }
    if (process.platform === "win32") {
      await execFileAsync("tar", ["-xf", archivePath, "-C", outDir], { timeout: 120_000, windowsHide: true });
      return;
    }
    await execFileAsync("unzip", ["-o", archivePath, "-d", outDir], { timeout: 120_000, windowsHide: true });
    return;
  }
  throw new Error(`Unsupported archive format: ${path.basename(archivePath)}`);
}

/** Locates the extracted Stockfish executable inside an extracted directory. */
function findStockfishBinary(root: string): string | null {
  const isWin = process.platform === "win32";
  const candidates: { path: string; size: number }[] = [];
  const walk = (dir: string, depth: number) => {
    let entries: import("node:fs").Dirent[];
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const full = path.join(dir, e.name);
      if (e.isDirectory() && depth > 0) {
        walk(full, depth - 1);
      } else if (e.isFile()) {
        const lower = e.name.toLowerCase();
        if (!lower.includes("stockfish")) continue;
        if (/\.(txt|md|pdf|nnue|png|jpg|svg|json|h|cpp|c|o|tar|gz|zip)$/i.test(lower)) continue;
        if (isWin && !lower.endsWith(".exe")) continue;
        try {
          const st = statSync(full);
          if (st.size > 1_000_000) candidates.push({ path: full, size: st.size });
        } catch {}
      }
    }
  };
  walk(root, 3);
  candidates.sort((a, b) => b.size - a.size);
  return candidates[0]?.path ?? null;
}

function fmtMb(bytes: number): string {
  return `${(bytes / 1e6).toFixed(1)} MB`;
}

/** Downloads, extracts, UCI-verifies, and activates the latest official Stockfish binary in data/engines/. */
async function updateStockfish(rt: GlobalUpdateRuntime): Promise<string> {
  rt.job = { ...rt.job, current: "stockfish", progress: 5, message: "Checking official Stockfish release on GitHub…" };
  const res = await fetch("https://api.github.com/repos/official-stockfish/Stockfish/releases/latest", {
    headers: { "User-Agent": UA, Accept: "application/vnd.github+json" },
    signal: rt.abort?.signal,
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`GitHub returned HTTP ${res.status} for Stockfish releases.`);
  const rel = (await res.json()) as {
    tag_name?: string;
    name?: string;
    assets?: { name: string; browser_download_url: string; size?: number }[];
  };

  const asset = pickStockfishAsset(rel.assets ?? [], process.platform, process.arch);
  if (!asset) throw new Error(`No official Stockfish binary found for ${process.platform}/${process.arch}.`);

  const tag = (rel.tag_name ?? "latest").replace(/[^a-zA-Z0-9._-]+/g, "_");
  const enginesDir = dataPath("engines");
  mkdirSync(enginesDir, { recursive: true });
  const archivePath = path.join(enginesDir, asset.name);
  const extractDir = path.join(enginesDir, `stockfish-${tag}`);

  rt.job = { ...rt.job, progress: 10, message: `Downloading ${rel.name ?? tag} (${fmtMb(asset.size)})…` };
  await downloadToFile(
    asset.url,
    archivePath,
    (pct, loaded, total) => {
      rt.job = {
        ...rt.job,
        progress: Math.max(10, Math.min(70, 10 + Math.round(pct * 0.6))),
        message: `Downloading ${rel.name ?? tag}… ${fmtMb(loaded)}${total ? ` / ${fmtMb(total)}` : ""} (${pct}%)`,
      };
    },
    rt.abort!.signal,
  );

  rt.job = { ...rt.job, progress: 75, message: `Extracting ${asset.name}…` };
  if (existsSync(extractDir)) rmSync(extractDir, { recursive: true, force: true });
  await extractReleaseArchive(archivePath, extractDir);
  try {
    rmSync(archivePath, { force: true });
  } catch {}

  const binPath = findStockfishBinary(extractDir);
  if (!binPath) throw new Error("Downloaded archive did not contain a Stockfish executable.");
  if (process.platform !== "win32") chmodSync(binPath, 0o755);

  rt.job = { ...rt.job, progress: 88, message: "Verifying Stockfish via UCI…" };
  const probe = await probeEngine(binPath, 8000);
  const versionTuple = parseStockfishVersion(probe.name) ?? parseStockfishVersion(rel.tag_name);
  const displayName = (probe.name ?? rel.name ?? `Stockfish ${versionTuple?.join(".") ?? tag}`).slice(0, 40);

  // Register and activate in Bastion engine settings, preserving any existing Syzygy path & depth.
  const raw = await getSetting("engines");
  const parsed = raw ? validateEngineSettings(raw) : null;
  const cur = parsed?.ok ? parsed.value : DEFAULT_ENGINE_SETTINGS;

  const prevActive = cur.locals.find((l) => l.id === cur.active);
  const prevStockfish = prevActive && /stockfish/i.test(`${prevActive.name} ${prevActive.path}`) ? prevActive : cur.locals.find((l) => /stockfish/i.test(`${l.name} ${l.path}`));
  const syzygy = prevStockfish?.syzygy ?? (existsSync(dataPath("syzygy")) ? dataPath("syzygy") : undefined);
  const depth = prevStockfish?.depth ?? 22;

  // Update the existing Stockfish entry in place so upgrades never leave duplicate Stockfish rows behind.
  const managedId = "loc-stockfish-managed";
  const existingIdx = cur.locals.findIndex(
    (l) => l.id === managedId || l.path === binPath || (prevStockfish && l.id === prevStockfish.id),
  );
  const entry = {
    id: existingIdx >= 0 ? cur.locals[existingIdx].id : managedId,
    name: displayName,
    path: binPath,
    depth,
    ...(syzygy ? { syzygy } : {}),
  };
  const nextLocals = existingIdx >= 0 ? cur.locals.map((l, i) => (i === existingIdx ? entry : l)) : [...cur.locals, entry];
  const nextSettings = { ...cur, active: entry.id, locals: nextLocals };
  const valid = validateEngineSettings(nextSettings);
  if (!valid.ok) throw new Error(valid.error);

  await stopAllLocalBridges();
  await setSetting("engines", valid.value);
  await deleteSetting("updatesCache").catch(() => {});

  rt.job = { ...rt.job, progress: 100, message: `Updated to ${displayName}.` };
  return `Installed and activated ${displayName} (${binPath}).`;
}

/** Pulls latest CSSLab/maia3 commits and refreshes editable install in the Maia virtualenv. */
async function updateMaia3(rt: GlobalUpdateRuntime): Promise<string> {
  rt.job = { ...rt.job, current: "maia3", progress: 10, message: "Locating Maia-3 checkout…" };
  const s = await getMaiaSettings();
  if (!existsSync(s.python)) {
    throw new Error("Local Maia-3 Python environment is not installed on this machine.");
  }

  const venvBin = path.dirname(s.python);
  const venvDir = path.dirname(venvBin);
  const repoDir = [path.dirname(venvDir), venvDir].find((d) => existsSync(path.join(d, ".git")));
  if (!repoDir) {
    throw new Error("Maia-3 is not installed from a Git checkout; update it manually with pip.");
  }

  rt.job = { ...rt.job, progress: 30, message: "Pulling latest CSSLab/maia3 commits…" };
  await execFileAsync("git", ["-C", repoDir, "pull", "--ff-only"], { timeout: 60_000, windowsHide: true });

  rt.job = { ...rt.job, progress: 65, message: "Refreshing Maia-3 package in virtualenv…" };
  await execFileAsync(s.python, ["-m", "pip", "install", "--no-deps", "-e", repoDir], { timeout: 120_000, windowsHide: true });

  stopMaia();
  const { stdout: shaOut } = await execFileAsync("git", ["-C", repoDir, "rev-parse", "--short", "HEAD"], { timeout: 5000, windowsHide: true });
  const sha = shaOut.trim();
  await deleteSetting("updatesCache").catch(() => {});

  rt.job = { ...rt.job, progress: 100, message: `Maia-3 updated (${sha}).` };
  return `Maia-3 updated to commit ${sha} and worker reloaded.`;
}

/** Downloads the latest Lichess CC0 puzzle database and runs scripts/import-puzzles.mjs. */
async function updateLichessPuzzles(rt: GlobalUpdateRuntime): Promise<string> {
  const destDir = path.join(/*turbopackIgnore: true*/ process.cwd(), "data-src", "puzzles");
  const destFile = path.join(destDir, "lichess_db_puzzle.csv.zst");

  rt.job = { ...rt.job, current: "lichess-puzzles", progress: 5, message: "Downloading Lichess puzzle database (~311 MB)…" };
  await downloadToFile(
    "https://database.lichess.org/lichess_db_puzzle.csv.zst",
    destFile,
    (pct, loaded, total) => {
      rt.job = {
        ...rt.job,
        progress: Math.max(5, Math.min(45, 5 + Math.round(pct * 0.4))),
        message: `Downloading Lichess puzzles… ${fmtMb(loaded)}${total ? ` / ${fmtMb(total)}` : ""} (${pct}%)`,
      };
    },
    rt.abort!.signal,
  );

  rt.job = { ...rt.job, progress: 50, message: "Importing puzzles into SQLite (this takes a few minutes)…" };
  const script = path.join(/*turbopackIgnore: true*/ process.cwd(), "scripts", "import-puzzles.mjs");

  const finalLine = await new Promise<string>((resolve, reject) => {
    const child = spawn(process.execPath, [script], { cwd: process.cwd(), stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    rt.child = child;
    let last = "";
    let errTail = "";

    child.stdout.on("data", (d: Buffer) => {
      const lines = d.toString("utf8").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      for (const line of lines) {
        last = line;
        const mRead = /^(\d+)M rows read/.exec(line);
        const mPct = /^(\d+)%$/.exec(line);
        if (mRead) {
          const m = Number(mRead[1]);
          rt.job = { ...rt.job, progress: Math.min(75, 50 + Math.round((m / 6.5) * 25)), message: `Reading puzzles (${line})…` };
        } else if (mPct) {
          rt.job = { ...rt.job, progress: Math.min(98, 76 + Math.round(Number(mPct[1]) * 0.22)), message: `Indexing puzzles (${mPct[1]}%)…` };
        } else if (line.startsWith("Indexing") || line.startsWith("Building") || line.startsWith("Done")) {
          rt.job = { ...rt.job, message: line };
        }
      }
    });
    child.stderr.on("data", (d: Buffer) => {
      errTail = (errTail + d.toString("utf8")).slice(-1000);
    });
    child.on("error", (e) => {
      if (rt.child === child) rt.child = null;
      reject(e);
    });
    child.on("close", (code) => {
      if (rt.child === child) rt.child = null;
      if (rt.abort?.signal.aborted) reject(new Error("Cancelled"));
      else if (code === 0) resolve(last || "Lichess puzzle database imported.");
      else reject(new Error(errTail.trim() || `Puzzle import exited with code ${code ?? "unknown"}.`));
    });
  });

  await deleteSetting("updatesCache").catch(() => {});
  rt.job = { ...rt.job, progress: 100, message: finalLine };
  return finalLine;
}

/** Starts a 1-click update for Stockfish, Maia-3, Lichess Puzzles, or all available auto-updatable services. */
export async function startServiceUpdate(target: AutoUpdateTarget): Promise<ServiceUpdateJob> {
  const rt = runtime();
  if (rt.job.state === "running") {
    throw new Error("An update is already running. Wait for it to finish or cancel it first.");
  }

  let queue: ("stockfish" | "maia3" | "lichess-puzzles")[] = [];
  if (target === "all") {
    const report = await checkAllUpdates({ force: true });
    for (const item of report.items) {
      if (item.status === "update-available" && (item.id === "stockfish" || item.id === "maia3" || item.id === "lichess-puzzles")) {
        queue.push(item.id);
      }
    }
    if (queue.length === 0) {
      rt.job = {
        state: "done",
        target: "all",
        progress: 100,
        message: "All auto-updatable services are already up to date.",
        results: [],
        finishedAt: new Date().toISOString(),
      };
      return rt.job;
    }
  } else {
    queue = [target];
  }

  const abort = new AbortController();
  rt.abort = abort;
  rt.job = {
    state: "running",
    target,
    current: queue[0],
    progress: 2,
    message: `Starting update (${queue.join(", ")})…`,
    results: [],
    startedAt: new Date().toISOString(),
  };

  void (async () => {
    const results: { target: string; ok: boolean; message: string }[] = [];
    try {
      for (const step of queue) {
        if (abort.signal.aborted) throw new Error("Cancelled");
        try {
          const msg =
            step === "stockfish"
              ? await updateStockfish(rt)
              : step === "maia3"
                ? await updateMaia3(rt)
                : await updateLichessPuzzles(rt);
          results.push({ target: step, ok: true, message: msg });
        } catch (e) {
          const msg = (e as Error).message;
          if (abort.signal.aborted || msg === "Cancelled") throw new Error("Cancelled");
          results.push({ target: step, ok: false, message: msg });
        }
      }
      const anyFailed = results.some((r) => !r.ok);
      await checkAllUpdates({ force: true }).catch(() => {});
      rt.job = {
        state: anyFailed ? "error" : "done",
        target,
        progress: anyFailed ? rt.job.progress : 100,
        message: anyFailed
          ? results.filter((r) => !r.ok).map((r) => `${r.target}: ${r.message}`).join(" | ")
          : results.map((r) => r.message).join(" "),
        results,
        error: anyFailed ? results.filter((r) => !r.ok).map((r) => r.message).join("; ") : undefined,
        startedAt: rt.job.startedAt,
        finishedAt: new Date().toISOString(),
      };
    } catch (e) {
      const cancelled = abort.signal.aborted || (e as Error).message === "Cancelled";
      rt.job = {
        state: cancelled ? "cancelled" : "error",
        target,
        progress: 0,
        message: cancelled ? "Update cancelled." : (e as Error).message,
        results,
        error: cancelled ? undefined : (e as Error).message,
        startedAt: rt.job.startedAt,
        finishedAt: new Date().toISOString(),
      };
    } finally {
      rt.abort = null;
      rt.child = null;
    }
  })();

  return rt.job;
}

/** Cancels any running service update job. */
export function cancelServiceUpdate(): void {
  const rt = runtime();
  rt.abort?.abort();
  if (rt.child) {
    try {
      rt.child.kill();
    } catch {}
    rt.child = null;
  }
  if (rt.job.state === "running") {
    rt.job = {
      ...rt.job,
      state: "cancelled",
      message: "Update cancelled.",
      finishedAt: new Date().toISOString(),
    };
  }
}
