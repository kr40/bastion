"use client";

import { Server } from "lucide-react";
import { useEffect, useState } from "react";
import { useHostInfo } from "@/lib/host";

/**
 * Calm banner at the top of Settings clarifying which machine Bastion is running on
 * (server paths & data) versus settings saved only in the current browser.
 */
export function HostBanner() {
  const host = useHostInfo();
  const [remote, setRemote] = useState(false);

  useEffect(() => {
    const h = window.location.hostname;
    const isLocal = h === "localhost" || h === "127.0.0.1" || h === "::1" || h === "[::1]";
    if (!isLocal) {
      const t = setTimeout(() => setRemote(true), 0);
      return () => clearTimeout(t);
    }
  }, []);

  if (!host) return null;

  return (
    <div className="mt-4 flex items-start gap-3 rounded-panel border border-line bg-surface px-4 py-3 text-small">
      <Server aria-hidden className="mt-0.5 size-4 shrink-0 text-brass-text" />
      <p className="min-w-0 text-ink-soft">
        <strong className="font-semibold text-ink">
          Bastion is running on <code className="rounded-[4px] bg-surface-sunk px-1.5 py-0.5 font-mono text-caption text-ink">{host.hostname}</code> ({host.platform}).
        </strong>{" "}
        {remote ? (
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
        )}
      </p>
    </div>
  );
}
