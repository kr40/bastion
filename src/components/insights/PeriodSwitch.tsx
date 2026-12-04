import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { type AccountOption, AccountSwitch } from "./AccountSwitch";

const PERIODS = [
  { key: "recent", label: "Last 100 games" },
  { key: "year", label: "Last 12 months" },
  { key: "all", label: "All time" },
] as const;

/**
 * Which of your games a page looks at (PLAN-4 phase 32). Recent games say how
 * you play now; the whole history shows what changed. Plain links, so the
 * choice is in the address and the page stays a server page.
 */
export function PeriodSwitch({
  value,
  path,
  games,
  account,
  accounts,
}: {
  value: "recent" | "year" | "all";
  path: string;
  games?: number;
  account?: string;
  accounts?: AccountOption[];
}) {
  const hrefFor = (key: "recent" | "year" | "all") => {
    const q = new URLSearchParams();
    if (key !== "recent") q.set("period", key);
    if (account && accounts && accounts.length > 1) q.set("account", account);
    const s = q.toString();
    return s ? `${path}?${s}` : path;
  };
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <SegmentedControl
        label="Which games"
        value={value}
        options={PERIODS.map((p) => ({
          value: p.key,
          label: p.label,
          href: hrefFor(p.key),
        }))}
      />
      {accounts && accounts.length > 1 && account && (
        <AccountSwitch accounts={accounts} value={account} path={path} period={value} />
      )}
      {games !== undefined && <p className="tabular text-small text-ink-soft">{games.toLocaleString("en-US")} games</p>}
    </div>
  );
}
