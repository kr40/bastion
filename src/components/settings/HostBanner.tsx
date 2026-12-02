"use client";

import { ChevronDown, Server } from "lucide-react";
import { useEffect, useState } from "react";
import { useHostInfo } from "@/lib/host";

/**
 * Calm banner at the top of Settings clarifying which machine Bastion is running on
 * (server paths & data) versus settings saved only in the current browser.
 * Mobile (< sm): collapses into a crisp 1-line M3 chip that expands on tap.
 * Desktop (sm+): full banner always visible.
 */
export function HostBanner() {
  const host = useHostInfo();
  const [remote, setRemote] = useState(false);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    const h = window.location.hostname;
    const isLocal = h === "localhost" || h === "127.0.0.1" || h === "::1" || h === "[::1]";
    if (!isLocal) {
      const t = setTimeout(() => setRemote(true), 0);
      return () => clearTimeout(t);
    }
  }, []);

  if (!host) return null;

  const details = remote ? (
    <>
      All file paths, local engines, databases, tablebases, Maia-3, and your saved games live on{" "}
      <strong className="font-semibold text-ink">{host.hostname}</strong> — not on the PC or phone you are browsing from. Only{" "}
      <strong className="font-semibold text-ink">Board and sound</strong> and{" "}
      <strong className="font-semibold text-ink">Left menu favorites</strong> are saved in this browser.
    </>
  ) : (
    <>
      File paths, local engines, databases, and your saved games live on{" "}
      <strong className="font-semibold text-ink">{host.hostname}</strong>.{" "}
      <strong className="font-semibold text-ink">Board and sound</strong> and{" "}
      <strong className="font-semibold text-ink">Left menu favorites</strong> are saved in this browser.
    </>
  );

  return (
    <div className="mt-3 rounded-2xl border border-line bg-surface px-3.5 py-2.5 text-small sm:mt-4 sm:rounded-panel sm:px-4 sm:py-3">
      {/* Mobile (< sm): sleek 1-line collapsible M3 host pill */}
      <button
        type="button"
        onClick={() => setExpanded((e) => !e)}
        aria-expanded={expanded}
        className="flex w-full items-center gap-2.5 text-left sm:hidden"
      >
        <Server aria-hidden className="size-4 shrink-0 text-brass-text" />
        <span className="min-w-0 flex-1 truncate text-ink-soft">
          Host:{" "}
          <code className="rounded-[4px] bg-surface-sunk px-1.5 py-0.5 font-mono text-caption font-semibold text-ink">{host.hostname}</code>{" "}
          <span>({host.platform})</span>
        </span>
        <ChevronDown aria-hidden className={`size-4 shrink-0 text-ink-soft transition-transform ${expanded ? "rotate-180" : ""}`} />
      </button>
      {expanded && <p className="mt-2 border-t border-line pt-2 text-caption text-ink-soft sm:hidden">{details}</p>}

      {/* Desktop (sm+): full banner unchanged */}
      <div className="hidden items-start gap-3 sm:flex">
        <Server aria-hidden className="mt-0.5 size-4 shrink-0 text-brass-text" />
        <p className="min-w-0 text-ink-soft">
          <strong className="font-semibold text-ink">
            Bastion is running on <code className="rounded-[4px] bg-surface-sunk px-1.5 py-0.5 font-mono text-caption text-ink">{host.hostname}</code> ({host.platform}).
          </strong>{" "}
          {details}
        </p>
      </div>
    </div>
  );
}
