"use client";

import { ArrowRight, CheckCircle2, ExternalLink, HelpCircle, RefreshCw, Sparkles } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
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
  instructions?: string;
}

interface UpdatesReport {
  checkedAt: string;
  availableCount: number;
  items: ServiceUpdateItem[];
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
 * for newer releases and tells you what to download and replace.
 */
export function UpdatesPanel() {
  const [report, setReport] = useState<UpdatesReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const checkAll = async () => {
    setChecking(true);
    setError(null);
    try {
      const res = await fetch("/api/updates?force=1");
      const j = (await res.json().catch(() => null)) as (UpdatesReport & { error?: string }) | null;
      if (!res.ok || !j?.items) {
        setError(j?.error ?? "Could not check for updates right now.");
      } else {
        setReport(j);
      }
    } catch {
      setError("Could not reach the server to check for updates.");
    } finally {
      setLoading(false);
      setChecking(false);
    }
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

  const checkedText = report?.checkedAt
    ? new Date(report.checkedAt).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })
    : null;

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
            Checks official releases for Bastion, Stockfish, Lumbra&apos;s Gigabase, Maia-3, and Lichess puzzles — nothing is downloaded automatically.
            {checkedText ? ` Last checked ${checkedText}.` : ""}
          </p>
        </div>
        <Button
          variant="secondary"
          disabled={checking}
          onClick={() => void checkAll()}
          icon={<RefreshCw aria-hidden className={`size-4 ${checking ? "animate-spin" : ""}`} />}
        >
          {checking ? "Checking…" : "Check all now"}
        </Button>
      </div>

      {error && (
        <p role="alert" className="mt-3 text-small text-blunder">
          {error}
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
          {report.items.map((item) => (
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
              <div className="shrink-0 pt-0.5">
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
          ))}
        </ul>
      ) : null}
    </div>
  );
}
