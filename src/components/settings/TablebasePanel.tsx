"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { FIELD_LABEL } from "@/components/ui/Text";
import { hostLabel, useHostInfo } from "@/lib/host";

interface TablebaseState {
  files: number;
  maxPieces: number;
  dir: string;
  defaultDir: string;
  isCustomDir: boolean;
  remoteUrl: string;
}

const inputClass = "h-10 min-w-0 flex-1 rounded-control border border-line bg-surface px-3 font-mono text-small outline-none focus:border-brass";

/** Endgame tablebase status, custom local Syzygy folder, and optional remote tablebase server (PLAN-4 phase 39). */
export function TablebasePanel() {
  const host = hostLabel(useHostInfo());
  const [status, setStatus] = useState<TablebaseState | null>(null);
  const [dir, setDir] = useState("");
  const [remoteUrl, setRemoteUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    fetch("/api/tablebase?status=1")
      .then((r) => r.json() as Promise<TablebaseState>)
      .then((s) => {
        if (!live) return;
        setStatus(s);
        setDir(s.isCustomDir ? s.dir : "");
        setRemoteUrl(s.remoteUrl ?? "");
      })
      .catch(() => {
        if (live) setStatus({ files: 0, maxPieces: 0, dir: "", defaultDir: "", isCustomDir: false, remoteUrl: "" });
      });
    return () => {
      live = false;
    };
  }, []);

  const save = async (payload: { dir?: string; remoteUrl?: string }) => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/tablebase", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => ({}))) as TablebaseState & { error?: string };
      if (!res.ok) throw new Error(data.error ?? "Couldn't save tablebase settings.");
      setStatus(data);
      setDir(data.isCustomDir ? data.dir : "");
      setRemoteUrl(data.remoteUrl ?? "");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (!status) return <div className="skeleton h-24 w-full" />;
  const have =
    status.maxPieces >= 6
      ? "up to six pieces"
      : status.maxPieces === 5
        ? "three, four and five pieces"
        : status.maxPieces === 4
          ? "three and four pieces"
          : status.maxPieces === 3
            ? "three pieces"
            : null;

  return (
    <div className="flex flex-col gap-5 text-small">
      <div>
        <p>
          {have ? (
            <>
              <span className="font-semibold">Positions with {have}</span> ({status.files.toLocaleString("en-US")} files) are answered locally from{" "}
              <code className="break-all rounded-[4px] bg-surface-sunk px-1.5 py-0.5 font-mono text-caption">{status.dir}</code>. Up to seven pieces,{" "}
              {status.remoteUrl ? "your remote tablebase server and then " : ""}the Lichess tablebase is asked.
            </>
          ) : (
            <>
              No tablebase files found at{" "}
              <code className="break-all rounded-[4px] bg-surface-sunk px-1.5 py-0.5 font-mono text-caption">{status.dir || "data/syzygy"}</code>, so tablebase questions go to{" "}
              {status.remoteUrl ? "your remote tablebase server first, then " : ""}the Lichess tablebase online.
            </>
          )}
        </p>
        {status.maxPieces < 5 && (
          <p className="mt-2 text-ink-soft">
            The five-piece tables are a download of about 940 MB. Run <code className="rounded-[4px] bg-surface-sunk px-1.5 py-0.5">npm run tablebases</code> in the app&rsquo;s folder; it can be stopped and resumed.
            {status.maxPieces < 4 && (
              <>
                {" "}
                For three- and four-piece tables only (~4 MB): <code className="rounded-[4px] bg-surface-sunk px-1.5 py-0.5">npm run tablebases -- --small</code>.
              </>
            )}
          </p>
        )}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save({ dir: dir.trim() });
        }}
      >
        <label htmlFor="tb-dir" className={`block ${FIELD_LABEL}`}>
          Local Syzygy folder on {host} (optional override)
        </label>
        <div className="mt-1.5 flex flex-wrap gap-2">
          <input
            id="tb-dir"
            value={dir}
            onChange={(e) => setDir(e.target.value)}
            placeholder={status.defaultDir || "/path/to/syzygy"}
            spellCheck={false}
            className={inputClass}
          />
          <Button type="submit" variant="secondary" disabled={busy || dir.trim() === (status.isCustomDir ? status.dir : "")}>
            Save
          </Button>
          {status.isCustomDir && (
            <Button type="button" variant="quiet" disabled={busy} onClick={() => void save({ dir: "" })}>
              Reset
            </Button>
          )}
        </div>
        <p className="mt-1 text-caption text-ink-soft">Path on {host} (where Bastion is running). Leave blank to use the default data folder.</p>
      </form>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save({ remoteUrl: remoteUrl.trim() });
        }}
      >
        <label htmlFor="tb-remote" className={`block ${FIELD_LABEL}`}>
          Remote tablebase server (optional — e.g. 6-piece tables on your desktop PC)
        </label>
        <div className="mt-1.5 flex flex-wrap gap-2">
          <input
            id="tb-remote"
            value={remoteUrl}
            onChange={(e) => setRemoteUrl(e.target.value)}
            placeholder="http://100.x.y.z:3000/api/tablebase"
            spellCheck={false}
            className={inputClass}
          />
          <Button type="submit" variant="secondary" disabled={busy || remoteUrl.trim().replace(/\/+$/, "") === status.remoteUrl}>
            Save
          </Button>
          {status.remoteUrl && (
            <Button type="button" variant="quiet" disabled={busy} onClick={() => void save({ remoteUrl: "" })}>
              Clear
            </Button>
          )}
        </div>
        <p className="mt-1 text-caption text-ink-soft">
          Asked when local tables don&rsquo;t cover a position, before falling back to Lichess online. Safe to leave configured even when your desktop is turned off.
        </p>
      </form>

      {error && <p className="text-small text-blunder">{error}</p>}
    </div>
  );
}
