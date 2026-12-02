"use client";

import { Check, CheckCircle2, ExternalLink, FolderOpen, HardDrive, RefreshCw, Sparkles, Square, Trash2, Upload } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { hostLabel, useHostInfo } from "@/lib/host";
import type { GigabaseKind } from "@/lib/updates/gigabase-parse";

interface GigabaseRelease {
  kind: GigabaseKind;
  title: string;
  version: string;
  size: string;
  description: string;
  pageUrl: string;
}

interface GigabaseEntryStatus {
  kind: GigabaseKind;
  label: string;
  remote: GigabaseRelease | null;
  installedDb: { id: number; name: string; games: number; diskBytes: number } | null;
  installedVersion: string | null;
  updateAvailable: boolean;
}

interface GigabaseJobState {
  state: "idle" | "extracting" | "importing" | "error" | "cancelled";
  kind?: GigabaseKind;
  version?: string;
  progress: number;
  message: string;
  newDbId?: number;
  error?: string;
}

interface GigabasePendingCleanup {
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
  filesBytes: number;
  createdAt: string;
}

interface LocalGigabaseCandidate {
  path: string;
  name: string;
  kind: GigabaseKind | null;
  bytes: number;
  mtime: string;
  ext: ".7z" | ".zip" | ".pgn";
}

interface GigabaseStatus {
  checkedAt: string | null;
  checkError: string | null;
  sevenZipAvailable: boolean;
  downloadPageUrl: string;
  entries: Record<GigabaseKind, GigabaseEntryStatus>;
  job: GigabaseJobState;
  pendingCleanups: GigabasePendingCleanup[];
  localFiles: LocalGigabaseCandidate[];
}

const fmt = new Intl.NumberFormat("en-US");
const field = "h-10 w-full rounded-control border border-line-strong bg-paper px-3 text-small outline-none placeholder:text-ink-faint focus:border-brass";

function formatBytes(bytes: number): string {
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(1)} GB`;
  if (bytes >= 1e6) return `${Math.round(bytes / 1e6)} MB`;
  return `${Math.max(1, Math.round(bytes / 1e3))} KB`;
}

/**
 * Lumbra's Gigabase update notifier, .7z/.pgn import assistant, and post-import
 * replace & cleanup confirmation dialog (never deletes anything without asking).
 */
export function GigabaseUpdater({
  onDatabasesChanged,
  engineAvailable,
}: {
  onDatabasesChanged: () => void;
  engineAvailable: boolean;
}) {
  const [status, setStatus] = useState<GigabaseStatus | null>(null);
  const [checking, setChecking] = useState(false);
  const [installingKind, setInstallingKind] = useState<GigabaseKind | null>(null);
  const [activeCleanup, setActiveCleanup] = useState<GigabasePendingCleanup | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const promptedIds = useRef<Set<string>>(new Set());

  const fetchStatus = useCallback(async (force = false) => {
    try {
      const res = await fetch(force ? "/api/databases/gigabase?force=1" : "/api/databases/gigabase");
      if (!res.ok) return;
      const next = (await res.json()) as GigabaseStatus;
      setStatus(next);
      // Automatically open the confirmation dialog once when a newly finished import needs cleanup confirmation.
      const fresh = next.pendingCleanups.find((p) => !promptedIds.current.has(p.id));
      if (fresh) {
        promptedIds.current.add(fresh.id);
        setActiveCleanup(fresh);
        onDatabasesChanged();
      }
    } catch {
      // Non-fatal: keep existing view.
    }
  }, [onDatabasesChanged]);

  const checkNow = async () => {
    setChecking(true);
    try {
      await fetchStatus(true);
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    let active = true;
    fetch("/api/databases/gigabase")
      .then((r) => (r.ok ? (r.json() as Promise<GigabaseStatus>) : null))
      .then((next) => {
        if (!active || !next) return;
        setStatus(next);
        const fresh = next.pendingCleanups.find((p) => !promptedIds.current.has(p.id));
        if (fresh) {
          promptedIds.current.add(fresh.id);
          setActiveCleanup(fresh);
          onDatabasesChanged();
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [onDatabasesChanged]);

  const busy = status?.job.state === "extracting" || status?.job.state === "importing";
  useEffect(() => {
    if (!busy) return;
    const t = setInterval(() => {
      void fetchStatus(false);
      onDatabasesChanged();
    }, 2000);
    return () => clearInterval(t);
  }, [busy, fetchStatus, onDatabasesChanged]);

  const post = async (body: Record<string, unknown>) => {
    const res = await fetch("/api/databases/gigabase", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const j = (await res.json().catch(() => ({}))) as { error?: string } & Record<string, unknown>;
    return res.ok ? { ok: true as const, data: j } : { ok: false as const, error: j.error ?? "That didn't work." };
  };

  if (!status) return null;

  const entries = [status.entries.otb, status.entries.online];
  const anyUpdate = entries.some((e) => e.updateAvailable);
  const hasPending = status.pendingCleanups.length > 0;

  return (
    <div className="mt-4 rounded-panel border border-line bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-body font-semibold">Lumbra&apos;s Gigabase</h3>
          {anyUpdate ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-brass-wash px-2.5 py-0.5 text-caption font-semibold text-brass-text">
              <Sparkles aria-hidden className="size-3" />
              Update available
            </span>
          ) : status.checkedAt ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-surface-sunk px-2.5 py-0.5 text-caption text-ink-soft">
              <CheckCircle2 aria-hidden className="size-3" />
              Up to date
            </span>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a
            href={status.downloadPageUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-8 items-center gap-1.5 rounded-control px-2.5 text-small font-semibold text-brass-text hover:bg-surface-sunk"
          >
            Download page
            <ExternalLink aria-hidden className="size-3.5" />
          </a>
          <Button
            variant="quiet"
            onClick={() => void checkNow()}
            disabled={checking}
            icon={<RefreshCw aria-hidden className={`size-3.5 ${checking ? "animate-spin" : ""}`} />}
          >
            {checking ? "Checking…" : "Check now"}
          </Button>
        </div>
      </div>

      {status.checkError && (
        <p role="alert" className="mt-2 text-caption text-blunder">
          Could not check lumbrasgigabase.com: {status.checkError}
        </p>
      )}
      {error && (
        <p role="alert" className="mt-2 text-small text-blunder">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="mt-2 text-small text-ink-soft">
          {notice}
        </p>
      )}

      {/* Pending cleanup confirmation banner (if the modal was closed temporarily) */}
      {hasPending && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-control border border-brass/50 bg-brass-wash px-3.5 py-2.5">
          <div className="min-w-0 text-small">
            <span className="font-semibold text-ink">
              {status.pendingCleanups[0].newDbName} is ready.
            </span>{" "}
            <span className="text-ink-soft">
              Choose whether to delete the old database and downloaded files.
            </span>
          </div>
          <Button variant="primary" onClick={() => setActiveCleanup(status.pendingCleanups[0])} icon={<Trash2 aria-hidden className="size-3.5" />}>
            Review &amp; clean up
          </Button>
        </div>
      )}

      {/* Active extraction/import job bar */}
      {(status.job.state === "extracting" || status.job.state === "importing") && (
        <div className="mt-3 rounded-control border border-line-strong bg-paper px-3.5 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="tabular text-small font-semibold text-ink">{status.job.message}</p>
            <Button
              variant="quiet"
              onClick={async () => {
                await post({ action: "cancel" });
                void fetchStatus(false);
                onDatabasesChanged();
              }}
              icon={<Square aria-hidden className="size-3.5" />}
            >
              Cancel
            </Button>
          </div>
          <div
            className="mt-2 h-1.5 overflow-hidden rounded-full bg-line"
            role="progressbar"
            aria-valuenow={status.job.progress}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={status.job.message}
          >
            <div className="h-full rounded-full bg-brass transition-[width] duration-300" style={{ width: `${Math.max(3, status.job.progress)}%` }} />
          </div>
        </div>
      )}

      {status.job.state === "error" && status.job.error && (
        <p role="alert" className="mt-2 text-small text-blunder">
          Update failed: {status.job.error}
        </p>
      )}

      {/* OTB Complete & Online Complete rows */}
      <ul className="mt-3 divide-y divide-line border-t border-line">
        {entries.map((entry) => (
          <li key={entry.kind} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2.5">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-small font-semibold">{entry.label}</span>
                {entry.remote && (
                  <span className="tabular text-caption text-ink-soft">
                    Latest: <strong className="font-semibold text-ink">{entry.remote.version}</strong>
                    {entry.remote.size ? ` (${entry.remote.size} .7z)` : ""}
                  </span>
                )}
              </div>
              <p className="text-caption text-ink-soft">
                {entry.installedDb ? (
                  <>
                    <span className="sm:hidden">
                      {fmt.format(entry.installedDb.games)} games · {formatBytes(entry.installedDb.diskBytes)}
                      {entry.installedVersion ? ` · ${entry.installedVersion}` : ""}
                    </span>
                    <span className="hidden sm:inline">
                      Installed: <span className="text-ink">{entry.installedDb.name}</span> ({fmt.format(entry.installedDb.games)} games, {formatBytes(entry.installedDb.diskBytes)})
                      {entry.installedVersion ? ` · Version ${entry.installedVersion}` : " · Version not recorded"}
                    </span>
                  </>
                ) : (
                  "Not installed yet"
                )}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {entry.installedDb && !entry.installedVersion && entry.remote && (
                <Button
                  variant="quiet"
                  onClick={async () => {
                    setError(null);
                    const r = await post({ action: "mark-current", kind: entry.kind, version: entry.remote!.version });
                    if (!r.ok) return setError(r.error);
                    setNotice(`Marked ${entry.installedDb!.name} as version ${entry.remote!.version}.`);
                    void fetchStatus(false);
                  }}
                  icon={<Check aria-hidden className="size-3.5" />}
                >
                  Already {entry.remote.version}
                </Button>
              )}
              <Button
                variant={entry.updateAvailable ? "secondary" : "quiet"}
                disabled={!engineAvailable || busy}
                onClick={() => {
                  setError(null);
                  setNotice(null);
                  setInstallingKind(entry.kind);
                }}
                icon={<Upload aria-hidden className="size-3.5" />}
              >
                {entry.installedDb ? "Install update" : "Import archive"}
              </Button>
            </div>
          </li>
        ))}
      </ul>

      {installingKind && (
        <InstallGigabaseDialog
          entry={status.entries[installingKind]}
          downloadPageUrl={status.downloadPageUrl}
          sevenZipAvailable={status.sevenZipAvailable}
          localFiles={status.localFiles}
          onClose={() => setInstallingKind(null)}
          onStarted={() => {
            setInstallingKind(null);
            setNotice("Extraction and import started. Your existing database stays intact until you confirm cleanup.");
            void fetchStatus(false);
            onDatabasesChanged();
          }}
        />
      )}

      {activeCleanup && (
        <CleanupConfirmDialog
          cleanup={activeCleanup}
          onClose={() => setActiveCleanup(null)}
          onResolved={(summary) => {
            setActiveCleanup(null);
            setNotice(summary);
            void fetchStatus(false);
            onDatabasesChanged();
          }}
        />
      )}
    </div>
  );
}

function InstallGigabaseDialog({
  entry,
  downloadPageUrl,
  sevenZipAvailable,
  localFiles,
  onClose,
  onStarted,
}: {
  entry: GigabaseEntryStatus;
  downloadPageUrl: string;
  sevenZipAvailable: boolean;
  localFiles: LocalGigabaseCandidate[];
  onClose: () => void;
  onStarted: () => void;
}) {
  const host = hostLabel(useHostInfo());
  const matchingLocal = localFiles.filter((f) => f.kind === entry.kind || f.kind === null);
  const [filePath, setFilePath] = useState(matchingLocal[0]?.path ?? "");
  const [uploading, setUploading] = useState(false);
  const [uploadPct, setUploadPct] = useState(0);
  const [uploadNote, setUploadNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const xhrRef = useRef<XMLHttpRequest | null>(null);

  useEffect(() => {
    return () => {
      xhrRef.current?.abort();
    };
  }, []);

  const startImport = async (targetPath: string, sourceWasUploaded: boolean) => {
    setSubmitting(true);
    setError(null);
    const res = await fetch("/api/databases/gigabase", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        action: "start",
        kind: entry.kind,
        filePath: targetPath,
        version: entry.remote?.version,
        sourceWasUploaded,
      }),
    });
    const j = (await res.json().catch(() => ({}))) as { error?: string };
    setSubmitting(false);
    if (!res.ok) {
      setError(j.error ?? "Could not start the update.");
      return;
    }
    onStarted();
  };

  const handleBrowserUpload = (file: File) => {
    setError(null);
    setUploading(true);
    setUploadPct(0);
    setUploadNote(`Uploading ${file.name} (${formatBytes(file.size)})…`);

    const xhr = new XMLHttpRequest();
    xhrRef.current = xhr;
    xhr.open("POST", `/api/databases/gigabase/upload?filename=${encodeURIComponent(file.name)}`);
    xhr.setRequestHeader("content-type", "application/octet-stream");
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && ev.total > 0) {
        const pct = Math.min(100, Math.round((ev.loaded / ev.total) * 100));
        setUploadPct(pct);
        setUploadNote(`Uploading ${file.name}… ${formatBytes(ev.loaded)} / ${formatBytes(ev.total)} (${pct}%)`);
      }
    };
    xhr.onload = () => {
      xhrRef.current = null;
      setUploading(false);
      let j: { ok?: boolean; path?: string; error?: string } = {};
      try {
        j = JSON.parse(xhr.responseText) as typeof j;
      } catch {}
      if (xhr.status >= 200 && xhr.status < 300 && j.path) {
        void startImport(j.path, true);
      } else {
        setError(j.error ?? `Upload failed (HTTP ${xhr.status}).`);
      }
    };
    xhr.onerror = () => {
      xhrRef.current = null;
      setUploading(false);
      setError("Upload interrupted. Check your connection and try again.");
    };
    xhr.onabort = () => {
      xhrRef.current = null;
      setUploading(false);
      setUploadNote("");
    };
    xhr.send(file);
  };

  return (
    <Dialog label={`Update ${entry.label}`} onClose={onClose} width="max-w-lg">
      <div className="flex flex-col gap-4 p-6">
        <div>
          <h2 className="pr-6 text-h3">Update {entry.label}</h2>
          <p className="mt-1 text-small text-ink-soft">
            Download the PGN <strong className="font-semibold text-ink">{entry.label}</strong> archive
            {entry.remote ? ` (${entry.remote.version}, ${entry.remote.size})` : ""} from lumbrasgigabase.com, then upload it or pick it from disk below.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-line bg-paper px-3.5 py-2.5 text-small">
          <span className="text-ink-soft">1. Download the PGN .7z file in your browser</span>
          <a
            href={downloadPageUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 font-semibold text-brass-text hover:underline"
          >
            Open Lumbra&apos;s Gigabase
            <ExternalLink aria-hidden className="size-3.5" />
          </a>
        </div>

        {!sevenZipAvailable && (
          <p role="alert" className="rounded-control border border-line-strong bg-paper px-3 py-2 text-caption text-ink-soft">
            7-Zip (<code className="font-mono">7z</code>) was not detected on this server, so only extracted <code className="font-mono">.pgn</code> files can be imported directly. Install <code className="font-mono">p7zip-full</code> or 7-Zip to import <code className="font-mono">.7z</code> files directly.
          </p>
        )}

        {/* Option A: Upload directly from browser */}
        <div className="rounded-control border border-line bg-paper p-3.5">
          <p className="text-small font-semibold">Option A: Upload .7z or .pgn from your browser</p>
          <p className="mt-0.5 text-caption text-ink-soft">Streams directly to the server without holding the archive in memory.</p>
          {uploading ? (
            <div className="mt-3">
              <div className="flex items-center justify-between gap-2 text-caption text-ink-soft">
                <span className="tabular truncate">{uploadNote}</span>
                <button type="button" onClick={() => xhrRef.current?.abort()} className="font-semibold text-blunder hover:underline">
                  Cancel
                </button>
              </div>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-line">
                <div className="h-full rounded-full bg-brass transition-[width] duration-200" style={{ width: `${Math.max(2, uploadPct)}%` }} />
              </div>
            </div>
          ) : (
            <label className="mt-2.5 inline-flex h-9 cursor-pointer items-center gap-2 rounded-control border border-line-strong bg-surface px-3 text-small font-semibold hover:bg-surface-sunk">
              <Upload aria-hidden className="size-4" />
              Choose .7z, .zip, or .pgn file
              <input
                type="file"
                accept=".7z,.zip,.pgn"
                disabled={submitting}
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleBrowserUpload(f);
                }}
              />
            </label>
          )}
        </div>

        {/* Option B: Pick from server disk / ~/Downloads */}
        <form
          className="flex flex-col gap-3 rounded-control border border-line bg-paper p-3.5"
          onSubmit={(e) => {
            e.preventDefault();
            if (!filePath.trim()) return;
            void startImport(filePath, false);
          }}
        >
          <p className="text-small font-semibold">Option B: Use a file already on {host}</p>
          {matchingLocal.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <span className="text-caption text-ink-soft">Found in Downloads:</span>
              {matchingLocal.slice(0, 4).map((f) => (
                <button
                  key={f.path}
                  type="button"
                  onClick={() => setFilePath(f.path)}
                  className={`flex items-center justify-between gap-2 rounded-control border px-2.5 py-1.5 text-left text-caption transition-colors ${
                    filePath === f.path ? "border-brass bg-brass-wash text-ink" : "border-line hover:bg-surface-sunk text-ink-soft"
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-1.5 truncate font-mono">
                    <FolderOpen aria-hidden className="size-3.5 shrink-0" />
                    <span className="truncate">{f.name}</span>
                  </span>
                  <span className="tabular shrink-0">{formatBytes(f.bytes)}</span>
                </button>
              ))}
            </div>
          )}
          <label className="block text-caption text-ink-soft">
            Path to .7z, .zip, or .pgn file
            <input
              value={filePath}
              onChange={(e) => setFilePath(e.target.value)}
              placeholder="/home/user/Downloads/LumbrasGigabase_OTB_Complete.pgn.7z"
              spellCheck={false}
              className={`${field} mt-1 font-mono`}
            />
          </label>
          <p className="text-caption text-ink-soft">
            Your existing database stays untouched while Bastion extracts and imports the new version. Once finished, Bastion will ask before deleting the old database or downloaded files.
          </p>
          {error && (
            <p role="alert" className="text-small text-blunder">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="quiet" onClick={onClose} disabled={uploading || submitting}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={uploading || submitting || !filePath.trim()} icon={<HardDrive aria-hidden className="size-4" />}>
              {submitting ? "Starting…" : "Extract & import"}
            </Button>
          </div>
        </form>
      </div>
    </Dialog>
  );
}

function CleanupConfirmDialog({
  cleanup,
  onClose,
  onResolved,
}: {
  cleanup: GigabasePendingCleanup;
  onClose: () => void;
  onResolved: (summary: string) => void;
}) {
  const [deleteOldDb, setDeleteOldDb] = useState(cleanup.oldDbId !== null);
  const [deleteFiles, setDeleteFiles] = useState(cleanup.filesBytes > 0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const apply = async (skipAll: boolean) => {
    setBusy(true);
    setError(null);
    const body = skipAll
      ? { action: "dismiss-cleanup", id: cleanup.id }
      : { action: "resolve-cleanup", id: cleanup.id, deleteOldDb, deleteFiles };
    const res = await fetch("/api/databases/gigabase", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const j = (await res.json().catch(() => ({}))) as { error?: string; removedOldDb?: boolean; deletedFiles?: boolean; renamedTo?: string | null };
    setBusy(false);
    if (!res.ok) {
      setError(j.error ?? "Cleanup failed.");
      return;
    }
    if (skipAll || (!deleteOldDb && !deleteFiles)) {
      onResolved(`Kept both databases and downloaded files for ${cleanup.newDbName}.`);
      return;
    }
    const parts: string[] = [];
    if (j.removedOldDb) parts.push(`removed old "${cleanup.oldDbName}"${j.renamedTo ? ` and renamed the new database to "${j.renamedTo}"` : ""}`);
    if (j.deletedFiles) parts.push(`deleted ${formatBytes(cleanup.filesBytes)} of archive/PGN files`);
    onResolved(`Update complete: ${parts.join("; ")}.`);
  };

  return (
    <Dialog label={`Finish updating ${cleanup.targetName}`} onClose={onClose} width="max-w-md">
      <div className="p-6">
        <h2 className="pr-6 text-h3">{cleanup.newDbName} is ready</h2>
        <p className="mt-1.5 text-small text-ink-soft">
          The new database finished importing cleanly. Choose what you want Bastion to remove:
        </p>

        <div className="mt-4 flex flex-col gap-3">
          {cleanup.oldDbId !== null && (
            <label className="flex cursor-pointer items-start gap-2.5 rounded-control border border-line bg-paper p-3 text-small">
              <input
                type="checkbox"
                checked={deleteOldDb}
                onChange={(e) => setDeleteOldDb(e.target.checked)}
                className="mt-0.5 accent-[var(--brass)]"
              />
              <span>
                <span className="block font-semibold text-ink">
                  Delete old &ldquo;{cleanup.oldDbName}&rdquo; and replace it
                </span>
                <span className="block text-caption text-ink-soft">
                  Frees {formatBytes(cleanup.oldDbDiskBytes ?? 0)} ({fmt.format(cleanup.oldDbGames ?? 0)} games) and renames the new database to &ldquo;{cleanup.targetName}&rdquo;.
                </span>
              </span>
            </label>
          )}

          {cleanup.filesBytes > 0 && (
            <label className="flex cursor-pointer items-start gap-2.5 rounded-control border border-line bg-paper p-3 text-small">
              <input
                type="checkbox"
                checked={deleteFiles}
                onChange={(e) => setDeleteFiles(e.target.checked)}
                className="mt-0.5 accent-[var(--brass)]"
              />
              <span className="min-w-0">
                <span className="block font-semibold text-ink">
                  Delete archive &amp; extracted PGN files ({formatBytes(cleanup.filesBytes)})
                </span>
                <span className="mt-0.5 block truncate font-mono text-caption text-ink-soft" title={[cleanup.sourceFilePath, cleanup.extractedDirPath].filter(Boolean).join("\n")}>
                  {cleanup.sourceFilePath ?? cleanup.extractedDirPath}
                </span>
              </span>
            </label>
          )}
        </div>

        {error && (
          <p role="alert" className="mt-3 text-small text-blunder">
            {error}
          </p>
        )}

        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <Button type="button" variant="quiet" disabled={busy} onClick={() => void apply(true)}>
            Keep everything
          </Button>
          <Button
            type="button"
            variant="primary"
            disabled={busy}
            onClick={() => void apply(false)}
            icon={<Trash2 aria-hidden className="size-4" />}
          >
            {busy ? "Applying…" : deleteOldDb || deleteFiles ? "Delete selected" : "Done"}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
