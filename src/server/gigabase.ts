import "server-only";
import { type ChildProcess, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, rmSync, statSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  defaultGigabaseDbName,
  GIGABASE_DOWNLOAD_PAGE,
  type GigabaseKind,
  type GigabaseRelease,
  inferGigabaseKind,
  isNewerGigabaseVersion,
  matchGigabaseDbKind,
  parseGigabaseHtml,
} from "@/lib/updates/gigabase-parse";
import { dataPath } from "@/server/paths";
import { addDatabase, cancelImport, listDatabases, type RefDatabase, removeDatabase, renameDatabase } from "@/server/refdb";
import { deleteSetting, getSetting, setSetting } from "@/server/settings";

const UA = "Bastion/1.0 (+https://github.com/kr40/bastion)";
const CHECK_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours

export interface GigabaseInstalledRecord {
  dbId: number;
  version: string;
  updatedAt: string;
}

export interface GigabaseActiveImport {
  id: string;
  kind: GigabaseKind;
  version: string;
  newDbId: number;
  newDbName: string;
  targetName: string;
  oldDbId: number | null;
  oldDbName: string | null;
  oldDbGames: number | null;
  oldDbDiskBytes: number | null;
  sourceFilePath: string | null;
  extractedDirPath: string | null;
  sourceWasUploaded: boolean;
  createdAt: string;
}

export interface GigabasePendingCleanup extends GigabaseActiveImport {
  filesBytes: number;
}

interface GigabaseStoredState {
  installed: Partial<Record<GigabaseKind, GigabaseInstalledRecord>>;
  lastCheck?: {
    checkedAt: string;
    otb: GigabaseRelease | null;
    online: GigabaseRelease | null;
  };
  activeImports: GigabaseActiveImport[];
  pendingCleanups: GigabasePendingCleanup[];
}

export interface GigabaseJobState {
  state: "idle" | "extracting" | "importing" | "error" | "cancelled";
  kind?: GigabaseKind;
  version?: string;
  progress: number;
  message: string;
  newDbId?: number;
  error?: string;
}

export interface LocalGigabaseCandidate {
  path: string;
  name: string;
  kind: GigabaseKind | null;
  bytes: number;
  mtime: string;
  ext: ".7z" | ".zip" | ".pgn";
}

export interface GigabaseEntryStatus {
  kind: GigabaseKind;
  label: string;
  remote: GigabaseRelease | null;
  installedDb: { id: number; name: string; games: number; diskBytes: number } | null;
  installedVersion: string | null;
  updateAvailable: boolean;
}

export interface GigabaseStatus {
  checkedAt: string | null;
  checkError: string | null;
  sevenZipAvailable: boolean;
  downloadPageUrl: string;
  entries: Record<GigabaseKind, GigabaseEntryStatus>;
  job: GigabaseJobState;
  pendingCleanups: GigabasePendingCleanup[];
  localFiles: LocalGigabaseCandidate[];
}

interface GlobalGigabaseRuntime {
  job: GigabaseJobState;
  child: ChildProcess | null;
  cancelled: boolean;
  lastError: string | null;
}

const g = globalThis as unknown as { __bastionGigabase?: GlobalGigabaseRuntime };

function runtime(): GlobalGigabaseRuntime {
  return (g.__bastionGigabase ??= {
    job: { state: "idle", progress: 0, message: "" },
    child: null,
    cancelled: false,
    lastError: null,
  });
}

export function downloadsDir(): string {
  const dir = dataPath("refdb", ".downloads");
  mkdirSync(dir, { recursive: true });
  return dir;
}

async function readState(): Promise<GigabaseStoredState> {
  const raw = await getSetting<Partial<GigabaseStoredState>>("gigabase");
  return {
    installed: raw?.installed ?? {},
    lastCheck: raw?.lastCheck,
    activeImports: Array.isArray(raw?.activeImports) ? raw.activeImports : [],
    pendingCleanups: Array.isArray(raw?.pendingCleanups) ? raw.pendingCleanups : [],
  };
}

async function writeState(state: GigabaseStoredState): Promise<void> {
  await setSetting("gigabase", state);
  await deleteSetting("updatesCache").catch(() => {});
}

/** Finds a 7-Zip executable across Linux, macOS, and Windows. */
export function findSevenZip(): string | null {
  const env = process.env.BASTION_7Z_PATH ?? process.env.SEVENZIP_PATH;
  if (env && existsSync(env)) return env;

  const isWin = process.platform === "win32";
  const names = isWin ? ["7z.exe", "7za.exe", "7zz.exe"] : ["7z", "7za", "7zz"];
  for (const dir of (process.env.PATH ?? "").split(path.delimiter)) {
    if (!dir) continue;
    for (const name of names) {
      const full = path.join(dir, name);
      if (existsSync(full)) return full;
    }
  }

  const fixed = isWin
    ? [
        path.join(process.env.ProgramFiles ?? "C:\\Program Files", "7-Zip", "7z.exe"),
        path.join(process.env["ProgramFiles(x86)"] ?? "C:\\Program Files (x86)", "7-Zip", "7z.exe"),
      ]
    : ["/usr/bin/7z", "/usr/bin/7za", "/usr/local/bin/7z", "/opt/homebrew/bin/7z"];

  for (const p of fixed) {
    if (existsSync(p)) return p;
  }
  return null;
}

/** Recursively sums file sizes inside a path (file or directory). */
function diskUsageBytes(target: string | null): number {
  if (!target || !existsSync(target)) return 0;
  try {
    const st = statSync(target);
    if (st.isFile()) return st.size;
    if (!st.isDirectory()) return 0;
    let total = 0;
    for (const entry of readdirSync(target, { withFileTypes: true })) {
      total += diskUsageBytes(path.join(target, entry.name));
    }
    return total;
  } catch {
    return 0;
  }
}

/** Finds .pgn files inside a directory (up to 3 levels deep), rejecting any path escaping `root`. */
function findPgnFiles(root: string, depth = 3): string[] {
  const absRoot = path.resolve(root);
  const out: string[] = [];
  const walk = (dir: string, d: number) => {
    let entries: import("node:fs").Dirent[];
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const full = path.resolve(dir, e.name);
      if (!full.startsWith(absRoot + path.sep) && full !== absRoot) continue;
      if (e.isFile() && /\.pgn$/i.test(e.name)) out.push(full);
      else if (e.isDirectory() && d > 0) walk(full, d - 1);
    }
  };
  walk(absRoot, depth);
  return out;
}

/** Scans ~/Downloads and Bastion's .downloads folder for Gigabase .7z/.zip/.pgn archives. */
export function findLocalGigabaseFiles(): LocalGigabaseCandidate[] {
  const dirs = [path.join(os.homedir(), "Downloads"), dataPath("refdb", ".downloads")];
  const seen = new Set<string>();
  const results: LocalGigabaseCandidate[] = [];

  for (const dir of dirs) {
    let entries: import("node:fs").Dirent[];
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const e of entries) {
      if (!e.isFile()) continue;
      const extMatch = /\.(7z|zip|pgn)$/i.exec(e.name);
      if (!extMatch) continue;
      if (!/lumbra|gigabase|otb|online/i.test(e.name)) continue;
      const full = path.resolve(dir, e.name);
      if (seen.has(full)) continue;
      seen.add(full);
      try {
        const st = statSync(full);
        if (st.size < 1024) continue;
        results.push({
          path: full,
          name: e.name,
          kind: inferGigabaseKind(e.name),
          bytes: st.size,
          mtime: st.mtime.toISOString(),
          ext: `.${extMatch[1].toLowerCase()}` as ".7z" | ".zip" | ".pgn",
        });
      } catch {
        // Skip unreadable entries.
      }
    }
  }

  return results.sort((a, b) => b.mtime.localeCompare(a.mtime)).slice(0, 12);
}

/** Fetches Lumbra's Gigabase download area and parses latest OTB Complete & Online Complete versions. */
export async function fetchGigabaseReleases(): Promise<{ otb: GigabaseRelease | null; online: GigabaseRelease | null }> {
  const res = await fetch(GIGABASE_DOWNLOAD_PAGE, {
    headers: { "User-Agent": UA },
    signal: AbortSignal.timeout(12_000),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Lumbra's Gigabase returned HTTP ${res.status}.`);
  const html = await res.text();
  const parsed = parseGigabaseHtml(html);
  if (!parsed.otb && !parsed.online) {
    throw new Error("Could not find OTB Complete or Online Complete on Lumbra's Gigabase download page.");
  }
  return parsed;
}

/**
 * Reconciles persisted active imports against live databases from the Rust engine.
 * Whenever an active import finishes (`status === "ready"`), promotes it to
 * `pendingCleanups` (and records the newly installed version) WITHOUT deleting
 * the old database or files — the user is always asked first.
 */
async function reconcileImports(state: GigabaseStoredState, dbs: RefDatabase[]): Promise<boolean> {
  let changed = false;
  const byId = new Map(dbs.map((d) => [d.id, d]));

  const remainingActive: GigabaseActiveImport[] = [];
  for (const imp of state.activeImports) {
    const db = byId.get(imp.newDbId);
    if (!db) {
      // User removed the importing DB manually.
      changed = true;
      continue;
    }
    if (db.status === "ready") {
      // Promote to pending cleanup confirmation and record new installed version.
      const filesBytes =
        diskUsageBytes(imp.extractedDirPath) +
        (imp.sourceFilePath && (!imp.extractedDirPath || !imp.sourceFilePath.startsWith(imp.extractedDirPath))
          ? diskUsageBytes(imp.sourceFilePath)
          : 0);
      const oldDb = imp.oldDbId ? byId.get(imp.oldDbId) : undefined;
      const cleanup: GigabasePendingCleanup = {
        ...imp,
        newDbName: db.name,
        oldDbId: oldDb ? oldDb.id : null,
        oldDbName: oldDb ? oldDb.name : null,
        oldDbGames: oldDb ? oldDb.games : null,
        oldDbDiskBytes: oldDb ? oldDb.diskBytes : null,
        filesBytes,
      };
      // Only queue a cleanup confirmation if there's actually an old DB or files to ask about.
      if (cleanup.oldDbId !== null || cleanup.filesBytes > 0) {
        if (!state.pendingCleanups.some((p) => p.id === cleanup.id)) {
          state.pendingCleanups.push(cleanup);
        }
      }
      state.installed[imp.kind] = {
        dbId: db.id,
        version: imp.version,
        updatedAt: new Date().toISOString(),
      };
      const rt = runtime();
      if (rt.job.state === "importing" && rt.job.newDbId === imp.newDbId) {
        rt.job = { state: "idle", progress: 100, message: "" };
      }
      changed = true;
    } else if (db.status === "error" || db.status === "cancelled") {
      const rt = runtime();
      if (rt.job.state === "importing" && rt.job.newDbId === imp.newDbId) {
        rt.job = {
          state: db.status === "cancelled" ? "cancelled" : "error",
          kind: imp.kind,
          version: imp.version,
          progress: 0,
          message: db.status === "cancelled" ? "Import cancelled." : (db.error ?? "Import failed."),
          error: db.error ?? undefined,
        };
      }
      changed = true;
    } else {
      remainingActive.push(imp);
    }
  }
  state.activeImports = remainingActive;

  // Refresh pending cleanups so stale oldDbIds or file sizes stay accurate.
  const validCleanups: GigabasePendingCleanup[] = [];
  for (const p of state.pendingCleanups) {
    const newDb = byId.get(p.newDbId);
    if (!newDb) {
      changed = true;
      continue;
    }
    const oldDb = p.oldDbId ? byId.get(p.oldDbId) : undefined;
    const filesBytes =
      diskUsageBytes(p.extractedDirPath) +
      (p.sourceFilePath && (!p.extractedDirPath || !p.sourceFilePath.startsWith(p.extractedDirPath))
        ? diskUsageBytes(p.sourceFilePath)
        : 0);
    const nextOldId = oldDb ? oldDb.id : null;
    if (nextOldId !== p.oldDbId || filesBytes !== p.filesBytes || newDb.name !== p.newDbName) {
      p.oldDbId = nextOldId;
      p.oldDbName = oldDb ? oldDb.name : null;
      p.oldDbGames = oldDb ? oldDb.games : null;
      p.oldDbDiskBytes = oldDb ? oldDb.diskBytes : null;
      p.newDbName = newDb.name;
      p.filesBytes = filesBytes;
      changed = true;
    }
    if (p.oldDbId !== null || p.filesBytes > 0) {
      validCleanups.push(p);
    } else {
      changed = true;
    }
  }
  state.pendingCleanups = validCleanups;
  return changed;
}

/** Finds the currently installed RefDatabase for OTB or Online. */
function findInstalledDb(kind: GigabaseKind, state: GigabaseStoredState, dbs: RefDatabase[]): { db: RefDatabase | null; version: string | null } {
  const readyDbs = dbs.filter((d) => d.status === "ready");
  const rec = state.installed[kind];
  if (rec) {
    const found = readyDbs.find((d) => d.id === rec.dbId);
    if (found) return { db: found, version: rec.version };
  }
  // Fallback: match existing pre-feature databases by name/source.
  const matched = readyDbs.find((d) => matchGigabaseDbKind(d.name, d.sources) === kind) ?? null;
  return { db: matched, version: null };
}

/** Returns current Gigabase release status, installed DB info, active job, pending cleanups, and local candidates. */
export async function getGigabaseStatus(opts: { force?: boolean } = {}): Promise<GigabaseStatus> {
  const [state, { databases }] = await Promise.all([readState(), listDatabases().catch(() => ({ databases: [] as RefDatabase[] }))]);
  const rt = runtime();

  let stateChanged = await reconcileImports(state, databases);
  let checkError: string | null = null;

  const stale = !state.lastCheck || Date.now() - Date.parse(state.lastCheck.checkedAt) > CHECK_TTL_MS;
  if (opts.force || stale) {
    try {
      const releases = await fetchGigabaseReleases();
      state.lastCheck = { checkedAt: new Date().toISOString(), ...releases };
      rt.lastError = null;
      stateChanged = true;
    } catch (e) {
      checkError = (e as Error).message;
      rt.lastError = checkError;
    }
  }

  if (stateChanged) await writeState(state);

  const buildEntry = (kind: GigabaseKind): GigabaseEntryStatus => {
    const remote = state.lastCheck?.[kind] ?? null;
    const { db, version } = findInstalledDb(kind, state, databases);
    return {
      kind,
      label: kind === "otb" ? "OTB Complete" : "Online Complete",
      remote,
      installedDb: db ? { id: db.id, name: db.name, games: db.games, diskBytes: db.diskBytes } : null,
      installedVersion: version,
      updateAvailable: Boolean(remote && isNewerGigabaseVersion(version, remote.version)),
    };
  };

  // Sync live importing status if an activeImport is still running in the Rust engine.
  let job = rt.job;
  if (job.state === "idle" && state.activeImports.length > 0) {
    const first = state.activeImports[0];
    const activeDb = databases.find((d) => d.id === first.newDbId);
    if (activeDb) {
      const pct = activeDb.status === "reading" ? (activeDb.bytesTotal ? Math.round((activeDb.bytesDone / activeDb.bytesTotal) * 100) : 0) : Math.round(activeDb.stageProgress * 100);
      job = {
        state: "importing",
        kind: first.kind,
        version: first.version,
        progress: pct,
        message: `Importing ${first.newDbName} (${activeDb.status})…`,
        newDbId: first.newDbId,
      };
    }
  }

  return {
    checkedAt: state.lastCheck?.checkedAt ?? null,
    checkError,
    sevenZipAvailable: findSevenZip() !== null,
    downloadPageUrl: GIGABASE_DOWNLOAD_PAGE,
    entries: {
      otb: buildEntry("otb"),
      online: buildEntry("online"),
    },
    job,
    pendingCleanups: state.pendingCleanups,
    localFiles: findLocalGigabaseFiles(),
  };
}

/** Marks an existing installed Gigabase DB as already matching a specific release version. */
export async function markGigabaseCurrent(kind: GigabaseKind, version?: string): Promise<void> {
  const [state, { databases }] = await Promise.all([readState(), listDatabases()]);
  const { db } = findInstalledDb(kind, state, databases);
  if (!db) throw new Error(`No installed ${kind === "otb" ? "OTB" : "Online"} Gigabase database found.`);
  const targetVersion = version?.trim() || state.lastCheck?.[kind]?.version;
  if (!targetVersion) throw new Error("No remote release version available yet. Check for updates first.");
  state.installed[kind] = { dbId: db.id, version: targetVersion, updatedAt: new Date().toISOString() };
  await writeState(state);
}

/** Extracts a .7z or .zip archive into outDir using 7-Zip, updating progress in runtime(). */
function extractArchive(sevenZip: string, archivePath: string, outDir: string): Promise<void> {
  return new Promise((resolve, reject) => {
    mkdirSync(outDir, { recursive: true });
    const rt = runtime();
    const child = spawn(sevenZip, ["x", "-y", "-bsp1", `-o${outDir}`, archivePath], {
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });
    rt.child = child;
    let stderrTail = "";
    const parseProgress = (chunk: Buffer) => {
      const text = chunk.toString("utf8");
      const matches = [...text.matchAll(/\b(\d{1,3})%/g)];
      if (matches.length) {
        const pct = Math.min(100, Number(matches.at(-1)![1]));
        if (rt.job.state === "extracting") {
          rt.job = { ...rt.job, progress: pct, message: `Extracting archive… ${pct}%` };
        }
      }
    };
    child.stdout.on("data", parseProgress);
    child.stderr.on("data", (d: Buffer) => {
      stderrTail = (stderrTail + d.toString("utf8")).slice(-1000);
      parseProgress(d);
    });
    child.on("error", (err) => {
      if (rt.child === child) rt.child = null;
      reject(new Error(`Failed to run 7-Zip: ${err.message}`));
    });
    child.on("close", (code) => {
      if (rt.child === child) rt.child = null;
      if (rt.cancelled) {
        reject(new Error("Cancelled"));
      } else if (code === 0) {
        resolve();
      } else {
        reject(new Error(`7-Zip extraction failed (exit ${code ?? "unknown"})${stderrTail.trim() ? `: ${stderrTail.trim().split(/\r?\n/).at(-1)}` : ""}`));
      }
    });
  });
}

/**
 * Starts updating OTB Complete or Online Complete from a user-supplied .7z, .zip, or .pgn file.
 * Extracts if needed, starts the Rust engine import as a new database (keeping the existing one
 * intact!), and queues a confirmation prompt once ready.
 */
export async function startGigabaseUpdate(opts: {
  kind: GigabaseKind;
  filePath: string;
  version?: string;
  sourceWasUploaded?: boolean;
}): Promise<GigabaseJobState> {
  const rt = runtime();
  if (rt.job.state === "extracting") {
    throw new Error("Another archive extraction is already running.");
  }

  const cleanPath = path.resolve(opts.filePath.trim().replace(/^"(.*)"$/, "$1"));
  if (!existsSync(cleanPath)) throw new Error("There is no file at that path.");
  const st = statSync(cleanPath);
  if (!st.isFile()) throw new Error("Please select a .7z, .zip, or .pgn file (not a folder).");

  const ext = path.extname(cleanPath).toLowerCase();
  if (![".7z", ".zip", ".pgn"].includes(ext)) {
    throw new Error("Unsupported file type. Select a .7z, .zip, or .pgn file.");
  }

  const needsExtract = ext === ".7z" || ext === ".zip";
  const sevenZip = needsExtract ? findSevenZip() : null;
  if (needsExtract && !sevenZip) {
    throw new Error("7-Zip (7z) is required to extract .7z archives. Install 7-Zip / p7zip-full, or extract the .pgn first.");
  }

  const [state, { databases, engine }] = await Promise.all([readState(), listDatabases()]);
  if (!engine.available) throw new Error(engine.message ?? "The database engine is not available.");

  const version = opts.version?.trim() || state.lastCheck?.[opts.kind]?.version || new Date().toISOString().slice(0, 10);
  const { db: existingDb } = findInstalledDb(opts.kind, state, databases);
  const targetName = existingDb?.name ?? defaultGigabaseDbName(opts.kind);
  const newDbName = existingDb ? `${targetName} (${version})` : targetName;

  rt.cancelled = false;
  rt.job = {
    state: needsExtract ? "extracting" : "importing",
    kind: opts.kind,
    version,
    progress: 0,
    message: needsExtract ? "Extracting archive… 0%" : `Starting import of ${newDbName}…`,
  };

  // Run extraction + engine handoff asynchronously so the API responds immediately.
  void (async () => {
    let extractedDir: string | null = null;
    try {
      let importTarget = cleanPath;
      if (needsExtract && sevenZip) {
        const tag = `${opts.kind}-${version}-${Date.now().toString(36)}`;
        extractedDir = path.join(downloadsDir(), tag);
        await extractArchive(sevenZip, cleanPath, extractedDir);
        const pgns = findPgnFiles(extractedDir);
        if (pgns.length === 0) {
          throw new Error("No .pgn file was found inside that archive. Make sure you downloaded the PGN archive (not Scid .si4/.si5).");
        }
        importTarget = pgns.length === 1 ? pgns[0] : extractedDir;
      }

      if (rt.cancelled) throw new Error("Cancelled");

      rt.job = {
        state: "importing",
        kind: opts.kind,
        version,
        progress: 0,
        message: `Starting import of ${newDbName}…`,
      };

      const newDbId = await addDatabase(importTarget, newDbName);
      rt.job = {
        state: "importing",
        kind: opts.kind,
        version,
        progress: 0,
        message: `Importing ${newDbName}…`,
        newDbId,
      };

      const freshState = await readState();
      freshState.activeImports.push({
        id: randomBytes(8).toString("hex"),
        kind: opts.kind,
        version,
        newDbId,
        newDbName,
        targetName,
        oldDbId: existingDb?.id ?? null,
        oldDbName: existingDb?.name ?? null,
        oldDbGames: existingDb?.games ?? null,
        oldDbDiskBytes: existingDb?.diskBytes ?? null,
        sourceFilePath: cleanPath,
        extractedDirPath: extractedDir,
        sourceWasUploaded: Boolean(opts.sourceWasUploaded),
        createdAt: new Date().toISOString(),
      });
      await writeState(freshState);
    } catch (e) {
      const msg = (e as Error).message;
      // Clean up partial extracted directory only if extraction/add failed before engine accepted it.
      if (extractedDir && existsSync(extractedDir)) {
        try {
          rmSync(extractedDir, { recursive: true, force: true });
        } catch {}
      }
      rt.job = {
        state: rt.cancelled || msg === "Cancelled" ? "cancelled" : "error",
        kind: opts.kind,
        version,
        progress: 0,
        message: rt.cancelled || msg === "Cancelled" ? "Update cancelled." : msg,
        error: rt.cancelled || msg === "Cancelled" ? undefined : msg,
      };
    }
  })();

  return rt.job;
}

/** Cancels an active extraction or import job. */
export async function cancelGigabaseUpdate(): Promise<void> {
  const rt = runtime();
  rt.cancelled = true;
  if (rt.child) {
    try {
      rt.child.kill();
    } catch {}
    rt.child = null;
  }
  if (rt.job.state === "importing" && rt.job.newDbId) {
    await cancelImport(rt.job.newDbId).catch(() => {});
  }
  rt.job = { state: "cancelled", progress: 0, message: "Update cancelled." };
}

/**
 * Resolves a pending post-import cleanup confirmation.
 * NEVER deletes anything unless the user explicitly passed `deleteOldDb: true` and/or `deleteFiles: true`.
 */
export async function resolveGigabaseCleanup(opts: {
  id: string;
  deleteOldDb: boolean;
  deleteFiles: boolean;
}): Promise<{ removedOldDb: boolean; deletedFiles: boolean; renamedTo: string | null }> {
  const state = await readState();
  const idx = state.pendingCleanups.findIndex((p) => p.id === opts.id);
  if (idx === -1) throw new Error("That update cleanup prompt was already resolved.");

  const item = state.pendingCleanups[idx];
  let removedOldDb = false;
  let renamedTo: string | null = null;
  let deletedFiles = false;

  if (opts.deleteOldDb && item.oldDbId !== null) {
    await removeDatabase(item.oldDbId);
    removedOldDb = true;
    if (item.newDbName !== item.targetName) {
      await renameDatabase(item.newDbId, item.targetName).catch(() => {});
      renamedTo = item.targetName;
    }
  }

  if (opts.deleteFiles) {
    const dlRoot = path.resolve(downloadsDir());
    // Delete extracted temporary directory (must live inside data/refdb/.downloads).
    if (item.extractedDirPath) {
      const absExt = path.resolve(item.extractedDirPath);
      if (absExt.startsWith(dlRoot + path.sep) && existsSync(absExt)) {
        rmSync(absExt, { recursive: true, force: true });
        deletedFiles = true;
      }
    }
    // Delete the source archive/.pgn file the user confirmed removing.
    if (item.sourceFilePath && existsSync(item.sourceFilePath)) {
      const ext = path.extname(item.sourceFilePath).toLowerCase();
      if ([".7z", ".zip", ".pgn"].includes(ext)) {
        rmSync(item.sourceFilePath, { force: true });
        deletedFiles = true;
      }
    }
  }

  state.pendingCleanups.splice(idx, 1);
  await writeState(state);
  return { removedOldDb, deletedFiles, renamedTo };
}

/** Dismisses a pending cleanup prompt without deleting any database or files. */
export async function dismissGigabaseCleanup(id: string): Promise<void> {
  const state = await readState();
  state.pendingCleanups = state.pendingCleanups.filter((p) => p.id !== id);
  await writeState(state);
}
