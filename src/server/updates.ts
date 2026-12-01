import "server-only";
import { execFile } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { sql } from "drizzle-orm";
import { db } from "@/db/client";
import { DEFAULT_ENGINE_SETTINGS, validateEngineSettings } from "@/lib/engine/config";
import { compareVersionTuples, formatVersionTuple, parseGithubRepo, parseStockfishVersion } from "@/lib/updates/versions";
import { getGigabaseStatus } from "@/server/gigabase";
import { probeEngine } from "@/server/local-engines";
import { getMaiaSettings } from "@/server/maia";
import { getSetting, setSetting } from "@/server/settings";

const execFileAsync = promisify(execFile);
const UA = "Bastion/1.0 (+https://github.com/kr40/bastion)";
const CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
const PUZZLE_STALE_DAYS = 30;

export type UpdateStatus = "up-to-date" | "update-available" | "not-installed" | "unknown";

export interface ServiceUpdateItem {
  id: "bastion" | "stockfish" | "gigabase-otb" | "gigabase-online" | "maia3" | "lichess-puzzles";
  name: string;
  category: "app" | "engine" | "database" | "ai";
  status: UpdateStatus;
  installed: string | null;
  latest: string | null;
  latestDate: string | null;
  summary: string;
  actionLabel: string;
  actionHref: string;
  external: boolean;
  autoUpdatable?: boolean;
  instructions?: string;
}

export interface UpdatesReport {
  checkedAt: string;
  availableCount: number;
  items: ServiceUpdateItem[];
}

async function gitIn(cwd: string, args: string[]): Promise<string | null> {
  if (!existsSync(cwd)) return null;
  try {
    const { stdout } = await execFileAsync("git", ["-C", cwd, ...args], { timeout: 4000, windowsHide: true });
    return stdout.trim() || null;
  } catch {
    return null;
  }
}

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url, {
    headers: { "User-Agent": UA, Accept: "application/vnd.github+json, application/json" },
    signal: AbortSignal.timeout(10_000),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as T;
}

function shortDate(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10);
}

async function checkBastion(): Promise<ServiceUpdateItem> {
  const cwd = process.cwd();
  let pkgVersion = "1.0.0";
  try {
    const pkg = JSON.parse(readFileSync(path.join(cwd, "package.json"), "utf8")) as { version?: string };
    if (pkg.version) pkgVersion = pkg.version;
  } catch {}

  const [localSha, remoteUrl] = await Promise.all([gitIn(cwd, ["rev-parse", "--short", "HEAD"]), gitIn(cwd, ["remote", "get-url", "origin"])]);
  const repo = parseGithubRepo(remoteUrl) ?? "kr40/bastion";
  const repoUrl = `https://github.com/${repo}`;

  try {
    const commits = await fetchJson<{ sha?: string; html_url?: string; commit?: { message?: string; committer?: { date?: string } } }[]>(
      `https://api.github.com/repos/${repo}/commits?per_page=1`,
    );
    const head = commits[0];
    const remoteSha = head?.sha?.slice(0, 7) ?? null;
    const remoteDate = shortDate(head?.commit?.committer?.date);
    const firstLine = head?.commit?.message?.split("\n")[0]?.trim() ?? "";

    if (!remoteSha) {
      return {
        id: "bastion",
        name: "Bastion",
        category: "app",
        status: "unknown",
        installed: localSha ? `v${pkgVersion} (${localSha})` : `v${pkgVersion}`,
        latest: null,
        latestDate: null,
        summary: "Could not read latest commit from GitHub.",
        actionLabel: "View on GitHub",
        actionHref: repoUrl,
        external: true,
      };
    }

    const behind = Boolean(localSha && !remoteSha.startsWith(localSha) && !localSha.startsWith(remoteSha));
    return {
      id: "bastion",
      name: "Bastion",
      category: "app",
      status: localSha ? (behind ? "update-available" : "up-to-date") : "unknown",
      installed: localSha ? `v${pkgVersion} (${localSha})` : `v${pkgVersion}`,
      latest: remoteSha,
      latestDate: remoteDate,
      summary: behind
        ? `Newer commit on GitHub: "${firstLine.slice(0, 90)}"`
        : localSha
          ? "Running the latest commit on main."
          : "Not running from a Git checkout.",
      actionLabel: behind ? "View commits" : "View on GitHub",
      actionHref: behind ? `${repoUrl}/commits/main` : repoUrl,
      external: true,
      instructions: behind
        ? "Pull the latest changes with `git pull --ff-only && npm run build` and restart Bastion (or wait ~2 minutes if auto-update is enabled on your server)."
        : undefined,
    };
  } catch {
    return {
      id: "bastion",
      name: "Bastion",
      category: "app",
      status: "unknown",
      installed: localSha ? `v${pkgVersion} (${localSha})` : `v${pkgVersion}`,
      latest: null,
      latestDate: null,
      summary: "Could not reach GitHub to check for Bastion updates.",
      actionLabel: "View on GitHub",
      actionHref: repoUrl,
      external: true,
    };
  }
}

async function checkStockfish(): Promise<ServiceUpdateItem> {
  const rawEngines = await getSetting("engines");
  const parsed = rawEngines ? validateEngineSettings(rawEngines) : null;
  const eng = parsed?.ok ? parsed.value : DEFAULT_ENGINE_SETTINGS;

  // Prefer the active local Stockfish binary, otherwise any configured local Stockfish binary.
  const activeLocal = eng.locals.find((l) => l.id === eng.active);
  const candidate =
    (activeLocal && /stockfish/i.test(`${activeLocal.name} ${activeLocal.path}`) ? activeLocal : null) ??
    eng.locals.find((l) => /stockfish/i.test(`${l.name} ${l.path}`)) ??
    activeLocal ??
    null;

  let installedLabel: string | null = null;
  let installedTuple: number[] | null = null;
  let installedPath: string | null = null;

  if (candidate && existsSync(candidate.path)) {
    installedPath = candidate.path;
    const probed = await probeEngine(candidate.path, 4000).catch(() => null);
    const idName = probed?.name ?? candidate.name;
    installedLabel = idName;
    installedTuple = parseStockfishVersion(idName) ?? parseStockfishVersion(candidate.path);
  } else {
    // Fall back to bundled browser/Node stockfish npm package version.
    try {
      const pkg = JSON.parse(readFileSync(path.join(process.cwd(), "node_modules", "stockfish", "package.json"), "utf8")) as { version?: string };
      if (pkg.version) {
        installedLabel = `Bundled Stockfish ${pkg.version.split(".")[0]} (browser)`;
        installedTuple = parseStockfishVersion(`Stockfish ${pkg.version}`);
      }
    } catch {}
  }

  try {
    const rel = await fetchJson<{ tag_name?: string; name?: string; published_at?: string; html_url?: string }>(
      "https://api.github.com/repos/official-stockfish/Stockfish/releases/latest",
    );
    const latestTuple = parseStockfishVersion(rel.tag_name) ?? parseStockfishVersion(rel.name);
    const latestLabel = rel.name || (latestTuple ? `Stockfish ${formatVersionTuple(latestTuple)}` : rel.tag_name ?? null);
    const latestDate = shortDate(rel.published_at);

    let status: UpdateStatus = "unknown";
    if (!installedLabel) {
      status = "not-installed";
    } else if (installedTuple && latestTuple) {
      status = compareVersionTuples(installedTuple, latestTuple) < 0 ? "update-available" : "up-to-date";
    }

    return {
      id: "stockfish",
      name: "Stockfish",
      category: "engine",
      status,
      installed: installedLabel,
      latest: latestLabel,
      latestDate,
      summary:
        status === "update-available"
          ? `${latestLabel} is available (currently using ${installedLabel}).`
          : status === "up-to-date"
            ? `${installedLabel} matches the latest official release.`
            : status === "not-installed"
              ? "No native Stockfish engine configured yet."
              : `Latest official release is ${latestLabel}.`,
      actionLabel: "Download Stockfish",
      actionHref: "https://stockfishchess.org/download/",
      external: true,
      autoUpdatable: true,
      instructions:
        status === "update-available"
          ? installedPath
            ? `Download ${latestLabel} for your OS, replace the binary (or place it alongside ${installedPath}), and select it in Settings -> Advanced -> Engine.`
            : `Download ${latestLabel} for your OS and add the binary in Settings -> Advanced -> Engine.`
          : undefined,
    };
  } catch {
    return {
      id: "stockfish",
      name: "Stockfish",
      category: "engine",
      status: "unknown",
      installed: installedLabel,
      latest: null,
      latestDate: null,
      summary: "Could not reach GitHub to check Stockfish releases.",
      actionLabel: "Stockfish downloads",
      actionHref: "https://stockfishchess.org/download/",
      external: true,
    };
  }
}

async function checkMaia(): Promise<ServiceUpdateItem> {
  const s = await getMaiaSettings();
  const hasLocal = existsSync(s.python);
  const hasRemote = Boolean(s.remoteUrl);

  // If installed in a .venv inside a git clone (e.g. ~/maia3/.venv/bin/python), locate the repo root.
  let localSha: string | null = null;
  let repoDir: string | null = null;
  if (hasLocal) {
    const venvBin = path.dirname(s.python);
    const venvDir = path.dirname(venvBin);
    const candidates = [path.dirname(venvDir), venvDir];
    for (const dir of candidates) {
      if (existsSync(path.join(dir, ".git"))) {
        repoDir = dir;
        localSha = await gitIn(dir, ["rev-parse", "--short", "HEAD"]);
        break;
      }
    }
  }

  const installedLabel = hasLocal
    ? `${s.model}${localSha ? ` (${localSha})` : " (local)"}`
    : hasRemote
      ? `${s.model} (remote server)`
      : null;

  try {
    const commits = await fetchJson<{ sha?: string; commit?: { message?: string; committer?: { date?: string } } }[]>(
      "https://api.github.com/repos/CSSLab/maia3/commits?per_page=1",
    );
    const head = commits[0];
    const remoteSha = head?.sha?.slice(0, 7) ?? null;
    const remoteDate = shortDate(head?.commit?.committer?.date);

    let status: UpdateStatus = "unknown";
    if (!hasLocal && !hasRemote) {
      status = "not-installed";
    } else if (localSha && remoteSha) {
      status = !remoteSha.startsWith(localSha) && !localSha.startsWith(remoteSha) ? "update-available" : "up-to-date";
    } else if (hasRemote || hasLocal) {
      status = "up-to-date";
    }

    return {
      id: "maia3",
      name: "Maia-3",
      category: "ai",
      status,
      installed: installedLabel,
      latest: remoteSha,
      latestDate: remoteDate,
      summary:
        status === "not-installed"
          ? "Optional human-like move predictor is not configured."
          : status === "update-available"
            ? `Newer commit (${remoteSha}) available on CSSLab/maia3.`
            : "Maia-3 is up to date.",
      actionLabel: status === "not-installed" ? "Configure in Settings" : "View on GitHub",
      actionHref: status === "not-installed" ? "/settings#maia-heading" : "https://github.com/CSSLab/maia3",
      external: status !== "not-installed",
      autoUpdatable: Boolean(repoDir),
      instructions:
        status === "update-available" && repoDir
          ? `Update your Maia-3 checkout: cd ${repoDir} && git pull && ${s.python} -m pip install -e .`
          : undefined,
    };
  } catch {
    return {
      id: "maia3",
      name: "Maia-3",
      category: "ai",
      status: hasLocal || hasRemote ? "unknown" : "not-installed",
      installed: installedLabel,
      latest: null,
      latestDate: null,
      summary: "Could not reach GitHub to check Maia-3 updates.",
      actionLabel: "View on GitHub",
      actionHref: "https://github.com/CSSLab/maia3",
      external: true,
    };
  }
}

async function checkLichessPuzzles(): Promise<ServiceUpdateItem> {
  const [countRow, importedAt] = await Promise.all([
    db
      .run(sql`SELECT COALESCE((SELECT rowid FROM puzzles ORDER BY rowid DESC LIMIT 1), 0) AS n`)
      .then((r) => Number((r.rows[0] as unknown as { n?: number } | undefined)?.n ?? 0))
      .catch(() => 0),
    getSetting<string>("puzzlesImportedAt"),
  ]);

  const installedDate = shortDate(importedAt);
  const installedLabel =
    countRow > 0
      ? `${countRow.toLocaleString("en-US")} puzzles${installedDate ? ` (${installedDate})` : ""}`
      : null;

  try {
    const res = await fetch("https://database.lichess.org/lichess_db_puzzle.csv.zst", {
      method: "HEAD",
      headers: { "User-Agent": UA },
      signal: AbortSignal.timeout(10_000),
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const lastMod = res.headers.get("last-modified");
    const sizeBytes = Number(res.headers.get("content-length") ?? 0);
    const sizeMb = sizeBytes ? `${Math.round(sizeBytes / 1e6)} MB` : "";
    const remoteDate = shortDate(lastMod);

    let status: UpdateStatus = "unknown";
    if (countRow === 0) {
      status = "not-installed";
    } else if (installedDate && lastMod) {
      const ageDays = (Date.parse(lastMod) - Date.parse(installedDate)) / (24 * 60 * 60 * 1000);
      status = ageDays >= PUZZLE_STALE_DAYS ? "update-available" : "up-to-date";
    } else {
      // Puzzles are installed, import date wasn't recorded yet.
      status = "up-to-date";
    }

    return {
      id: "lichess-puzzles",
      name: "Lichess Puzzle Database",
      category: "database",
      status,
      installed: installedLabel,
      latest: remoteDate ? `${remoteDate}${sizeMb ? ` (${sizeMb})` : ""}` : null,
      latestDate: remoteDate,
      summary:
        status === "not-installed"
          ? "No local Lichess puzzles imported yet."
          : status === "update-available"
            ? `A newer monthly puzzle dump (${remoteDate}) is available on Lichess.`
            : `${countRow.toLocaleString("en-US")} puzzles installed. Lichess publishes new puzzles continuously.`,
      actionLabel: "Lichess database",
      actionHref: "https://database.lichess.org/#puzzles",
      external: true,
      autoUpdatable: true,
      instructions:
        status === "update-available" || status === "not-installed"
          ? "Download lichess_db_puzzle.csv.zst into data-src/puzzles/ and run `npm run puzzles:import`."
          : undefined,
    };
  } catch {
    return {
      id: "lichess-puzzles",
      name: "Lichess Puzzle Database",
      category: "database",
      status: countRow > 0 ? "unknown" : "not-installed",
      installed: installedLabel,
      latest: null,
      latestDate: null,
      summary: "Could not check database.lichess.org right now.",
      actionLabel: "Lichess database",
      actionHref: "https://database.lichess.org/#puzzles",
      external: true,
    };
  }
}

/** Checks all Bastion services for available updates (cached for 6 hours unless `force: true`). */
export async function checkAllUpdates(opts: { force?: boolean } = {}): Promise<UpdatesReport> {
  if (!opts.force) {
    const cached = await getSetting<UpdatesReport>("updatesCache");
    if (cached?.checkedAt && Date.now() - Date.parse(cached.checkedAt) < CACHE_TTL_MS && Array.isArray(cached.items)) {
      return cached;
    }
  }

  const [bastion, stockfish, gigabase, maia, puzzles] = await Promise.all([
    checkBastion(),
    checkStockfish(),
    getGigabaseStatus({ force: opts.force }).catch(() => null),
    checkMaia(),
    checkLichessPuzzles(),
  ]);

  const gbItem = (kind: "otb" | "online"): ServiceUpdateItem => {
    const entry = gigabase?.entries[kind] ?? null;
    const label = kind === "otb" ? "Lumbra's Gigabase (OTB Complete)" : "Lumbra's Gigabase (Online Complete)";
    const installed = entry?.installedDb
      ? `${entry.installedDb.name}${entry.installedVersion ? ` (${entry.installedVersion})` : ` (${entry.installedDb.games.toLocaleString("en-US")} games)`}`
      : null;
    const latest = entry?.remote ? `${entry.remote.version}${entry.remote.size ? ` (${entry.remote.size})` : ""}` : null;
    const status: UpdateStatus = !entry?.remote
      ? "unknown"
      : !entry.installedDb
        ? "not-installed"
        : entry.updateAvailable
          ? "update-available"
          : "up-to-date";

    return {
      id: kind === "otb" ? "gigabase-otb" : "gigabase-online",
      name: label,
      category: "database",
      status,
      installed,
      latest,
      latestDate: entry?.remote?.version ?? null,
      summary:
        status === "update-available"
          ? `Version ${entry!.remote!.version} is available. Download the PGN .7z and replace safely from Databases.`
          : status === "up-to-date"
            ? `Installed version ${entry!.installedVersion} is up to date.`
            : status === "not-installed"
              ? `Version ${entry?.remote?.version ?? "latest"} is available to download and import.`
              : "Could not check lumbrasgigabase.com right now.",
      actionLabel: "Open Databases",
      actionHref: "/games/databases",
      external: false,
      instructions:
        status === "update-available"
          ? "Download the PGN Complete .7z from lumbrasgigabase.com, then click Install update on the Databases page."
          : undefined,
    };
  };

  const items: ServiceUpdateItem[] = [bastion, stockfish, gbItem("otb"), gbItem("online"), maia, puzzles];
  const report: UpdatesReport = {
    checkedAt: new Date().toISOString(),
    availableCount: items.filter((i) => i.status === "update-available").length,
    items,
  };
  await setSetting("updatesCache", report).catch(() => {});
  return report;
}
