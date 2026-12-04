"use client";

import { useRouter } from "next/navigation";
import { haptic } from "@/lib/haptics";

export interface AccountOption {
  id: string;
  site: "chesscom" | "lichess";
  username: string;
  role: "primary" | "secondary";
}

export function buildInsightsQuery(opts: { period?: "recent" | "year" | "all"; account?: string; defaultAccount?: string }): string {
  const q = new URLSearchParams();
  if (opts.period && opts.period !== "recent") q.set("period", opts.period);
  if (opts.account && opts.account !== opts.defaultAccount) {
    q.set("account", opts.account);
  } else if (opts.account && !opts.defaultAccount && opts.account !== "all") {
    q.set("account", opts.account);
  }
  const s = q.toString();
  return s ? `?${s}` : "";
}

/**
 * Account filter dropdown shown whenever 2+ accounts are connected, so users can inspect
 * Insights, Progress, Results, Habits, or Openings for a single account or all combined.
 */
export function AccountSwitch({
  accounts,
  value,
  path,
  period,
}: {
  accounts: AccountOption[];
  value: string;
  path: string;
  period?: "recent" | "year" | "all";
}) {
  const router = useRouter();
  if (accounts.length <= 1) return null;

  const siteLabel = (site: "chesscom" | "lichess") => (site === "chesscom" ? "Chess.com" : "Lichess");

  return (
    <label className="inline-flex max-w-full items-center gap-2 text-small">
      <span className="sr-only">Account</span>
      <select
        aria-label="Filter by account"
        value={value}
        onChange={(e) => {
          haptic("tap");
          const next = e.target.value;
          const q = new URLSearchParams();
          if (period && period !== "recent") q.set("period", period);
          q.set("account", next);
          window.dispatchEvent(new CustomEvent("bastion:account-filter", { detail: next }));
          router.push(`${path}?${q.toString()}`);
        }}
        className="h-9 max-w-full rounded-control border border-line-strong bg-paper px-3 text-small font-medium text-ink outline-none focus:border-brass"
      >
        {accounts.map((a) => (
          <option key={a.id} value={a.id}>
            {a.username} · {siteLabel(a.site)}
            {a.role === "primary" ? " (Primary)" : ""}
          </option>
        ))}
        <option value="all">All accounts</option>
      </select>
    </label>
  );
}
