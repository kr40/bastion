import { SegmentedControl } from "@/components/ui/SegmentedControl";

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
export function PeriodSwitch({ value, path, games }: { value: "recent" | "year" | "all"; path: string; games?: number }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <SegmentedControl
        label="Which games"
        value={value}
        options={PERIODS.map((p) => ({
          value: p.key,
          label: p.label,
          href: p.key === "recent" ? path : `${path}?period=${p.key}`,
        }))}
      />
      {games !== undefined && <p className="tabular text-small text-ink-soft">{games.toLocaleString("en-US")} games</p>}
    </div>
  );
}
