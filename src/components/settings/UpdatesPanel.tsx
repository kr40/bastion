"use client";

import { ArrowRight, CheckCircle2, Download, ExternalLink, HelpCircle, RefreshCw, Sparkles, Square } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";

type UpdateStatus = "up-to-date" | "update-available" | "not-installed" | "unknown";

interface ServiceUpdateItem {
  id: string;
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

interface ServiceUpdateJob {
  state: "idle" | "running" | "done" | "error" | "cancelled";
  target?: string;
  current?: string;
  progress: number;
  message: string;
  results: { target: string; ok: boolean; message: string }[];
  error?: string;
}

interface UpdatesReport {
  checkedAt: string;
  availableCount: number;
  items: ServiceUpdateItem[];
  job?: ServiceUpdateJob;
}

function StatusPill({ status }: { status: UpdateStatus }) {
  if (status === "update-available") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-brass-soft px-2.5 py-0.5 text-caption font-semibold text-brass-text">
        <Sparkles aria-hidden className="size-3" />
        Update available
      </span>
    );
  }
  if (status === "up-to-date") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-surface-sunk px-2.5 py-0.5 text-caption text-ink-soft">
        <CheckCircle2 aria-hidden className="size-3" />
        Up to date
      </span>
    );
  }
  if (status === "not-installed") {
    return <span className="inline-flex items-center rounded-full bg-surface-sunk px-2.5 py-0.5 text-caption text-ink-faint">Not installed</span>;
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-surface-sunk px-2.5 py-0.5 text-caption text-ink-faint">
      <HelpCircle aria-hidden className="size-3" />
      Check unavailable
    </span>
  );
}

/**
 * Checks Bastion, Stockfish, Lumbra's Gigabase, Maia-3, and the Lichess puzzle dump
 * for newer releases, with 1-click Auto-update All and per-service Update now buttons.
 */
export function UpdatesPanel() {
  const [report, setReport] = useState<UpdatesReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchReport = useCallback(async (force = false) => {
    const res = await fetch(force ? "/api/updates?force=1" : "/api/updates");
    const j = (await res.json().catch(() => null)) as (UpdatesReport & { error?: string }) | null;
    if (!res.ok || !j?.items) {
      setError(j?.error ?? "Could not check for updates right now.");
      return;
    }
    setReport(j);
  }, []);

  const checkAll = async () => {
    setChecking(true);
    setError(null);
    try {
      await fetchReport(true);
    } catch {
      setError("Could not reach the server to check for updates.");
    } finally {
      setLoading(false);
      setChecking(false);
    }
  };

  const triggerUpdate = async (target: string) => {
    setError(null);
    try {
      const res = await fetch("/api/updates", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "update", target }),
      });
      const j = (await res.json().catch(() => null)) as { ok?: boolean; job?: ServiceUpdateJob; error?: string } | null;
      if (!res.ok) {
        setError(j?.error ?? "Could not start the update.");
        return;
      }
      if (j?.job) setReport((prev) => (prev ? { ...prev, job: j.job } : prev));
    } catch {
      setError("Could not reach the server to start the update.");
    }
  };

  const cancelUpdate = async () => {
    await fetch("/api/updates", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "cancel" }),
    }).catch(() => {});
    await fetchReport(false).catch(() => {});
  };

  useEffect(() => {
    let active = true;
    fetch("/api/updates")
      .then(async (res) => {
        const j = (await res.json().catch(() => null)) as (UpdatesReport & { error?: string }) | null;
        if (!active) return;
        if (!res.ok || !j?.items) setError(j?.error ?? "Could not check for updates right now.");
        else setReport(j);
      })
      .catch(() => {
        if (active) setError("Could not reach the server to check for updates.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const job = report?.job;
  const running = job?.state === "running";

  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => {
      void fetchReport(false).catch(() => {});
    }, 1500);
    return () => clearInterval(t);
  }, [running, fetchReport]);

  const checkedText = report?.checkedAt
    ? new Date(report.checkedAt).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })
    : null;

  const autoAvailableCount = report?.items.filter((i) => i.autoUpdatable && i.status === "update-available").length ?? 0;

  return (
    <div className="rounded-panel border border-line bg-surface p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="text-body font-semibold">Services &amp; releases</h4>
            {report && report.availableCount > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-brass-soft px-2.5 py-0.5 text-caption font-semibold text-brass-text">
                {report.availableCount} {report.availableCount === 1 ? "update" : "updates"} available
              </span>
            )}
          </div>
          <p className="mt-0.5 text-caption text-ink-soft">
            Check and update Stockfish, Maia-3, and Lichess puzzles in one click, or run <code className="font-mono">npm run updates</code> from your terminal.
            {checkedText ? ` Last checked ${checkedText}.` : ""}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {autoAvailableCount > 0 && (
            <Button
              variant="primary"
              disabled={running || checking}
              onClick={() => void triggerUpdate("all")}
              icon={<Download aria-hidden className="size-4" />}
            >
              Auto-update all ({autoAvailableCount})
            </Button>
          )}
          <Button
            variant="secondary"
            disabled={checking || running}
            onClick={() => void checkAll()}
            icon={<RefreshCw aria-hidden className={`size-4 ${checking ? "animate-spin" : ""}`} />}
          >
            {checking ? "Checking…" : "Check all now"}
          </Button>
        </div>
      </div>

      {error && (
        <p role="alert" className="mt-3 text-small text-blunder">
          {error}
        </p>
      )}

      {/* Live auto-update progress bar */}
      {running && job && (
        <div className="mt-4 rounded-control border border-line-strong bg-paper px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="tabular text-small font-semibold text-ink">{job.message}</p>
            <Button variant="quiet" onClick={() => void cancelUpdate()} icon={<Square aria-hidden className="size-3.5" />}>
              Cancel
            </Button>
          </div>
          <div
            className="mt-2 h-1.5 overflow-hidden rounded-full bg-line"
            role="progressbar"
            aria-valuenow={job.progress}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={job.message}
          >
            <div className="h-full rounded-full bg-brass transition-[width] duration-300" style={{ width: `${Math.max(3, job.progress)}%` }} />
          </div>
        </div>
      )}

      {job && job.state === "done" && job.message && (
        <p role="status" className="mt-3 rounded-control border border-line bg-paper px-3.5 py-2.5 text-small text-ink">
          {job.message}
        </p>
      )}

      {job && job.state === "error" && job.error && (
        <p role="alert" className="mt-3 rounded-control border border-blunder/40 bg-paper px-3.5 py-2.5 text-small text-blunder">
          Update failed: {job.error}
        </p>
      )}

      {loading && !report ? (
        <div className="mt-4 flex flex-col gap-2.5">
          <div className="skeleton h-14 w-full" aria-busy aria-label="Checking updates" />
          <div className="skeleton h-14 w-full" />
          <div className="skeleton h-14 w-full" />
        </div>
      ) : report ? (
        <ul className="mt-4 divide-y divide-line border-t border-line">
          {[...report.items]
            .sort((a, b) => Number(a.id.startsWith("gigabase-")) - Number(b.id.startsWith("gigabase-")))
            .map((item) => {
            const isUpdatingThis = running && job?.current === item.id;
            const canAuto = Boolean(item.autoUpdatable);
            const showAutoButton = canAuto && (isUpdatingThis || item.status === "update-available" || item.status === "not-installed");
            return (
              <li key={item.id} className="flex flex-col gap-2 py-3.5 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-small font-semibold text-ink">{item.name}</span>
                    <StatusPill status={item.status} />
                  </div>
                  <p className="mt-1 text-caption text-ink-soft">
                    <span>
                      Installed: <strong className="font-semibold text-ink">{item.installed ?? "None"}</strong>
                    </span>
                    {item.latest && (
                      <span>
                        {" · "}Latest: <strong className="font-semibold text-ink">{item.latest}</strong>
                        {item.latestDate && !item.latest.includes(item.latestDate) ? ` (${item.latestDate})` : ""}
                      </span>
                    )}
                  </p>
                  <p className="mt-1 text-small text-ink-soft">{item.summary}</p>
                  {item.instructions && (
                    <p className="mt-1.5 rounded-control border border-line bg-paper px-3 py-2 text-caption text-ink-soft">
                      {item.instructions}
                    </p>
                  )}
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-2 pt-0.5">
                  {showAutoButton && (
                    <Button
                      variant="primary"
                      disabled={running}
                      onClick={() => void triggerUpdate(item.id)}
                      icon={<Download aria-hidden className="size-3.5" />}
                    >
                      {isUpdatingThis ? "Updating…" : item.status === "not-installed" ? "Install now" : "Update now"}
                    </Button>
                  )}
                  {item.external ? (
                    <a
                      href={item.actionHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex h-9 items-center gap-1.5 rounded-control border border-line-strong px-3 text-small font-semibold text-ink transition-colors hover:bg-surface-sunk"
                    >
                      {item.actionLabel}
                      <ExternalLink aria-hidden className="size-3.5 text-ink-soft" />
                    </a>
                  ) : (
                    <Link
                      href={item.actionHref}
                      className="inline-flex h-9 items-center gap-1.5 rounded-control border border-line-strong px-3 text-small font-semibold text-ink transition-colors hover:bg-surface-sunk"
                    >
                      {item.actionLabel}
                      <ArrowRight aria-hidden className="size-3.5 text-ink-soft" />
                    </Link>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
