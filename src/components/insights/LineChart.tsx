"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Disclosure } from "@/components/ui/Disclosure";

export interface Point {
  /** ISO date. */
  x: string;
  y: number;
}

/** Clean tick values covering [min, max]. */
function ticks(min: number, max: number, count = 3): number[] {
  if (min === max) return [min];
  const raw = (max - min) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const out: number[] = [];
  for (let v = Math.floor(min / step) * step; v <= max + step / 2; v += step) out.push(Math.round(v));
  return out;
}

const fmtDay = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
const fmtFull = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
const fmtMonth = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { month: "short", year: "numeric" });

/**
 * A single-series line over time (dataviz skill: 2px line, ringed end dot,
 * hairline grid, crosshair readout, table view). One series, so no legend:
 * the heading names it.
 */
export function LineChart({ points, label, unit = "", height = 180, monthly = false }: { points: Point[]; label: string; unit?: string; height?: number; /** Points are months: label dates as "May 2019". */ monthly?: boolean }) {
  // A series that runs over most of a year or more is dated by month and year: "24 Nov" at both ends says nothing.
  const long = points.length > 1 && new Date(points.at(-1)!.x).getTime() - new Date(points[0].x).getTime() > 300 * 86_400_000;
  const fmtDate = monthly || long ? fmtMonth : fmtDay;
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(560);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(240, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // The table view: every point when there are few, otherwise the last value of each month, newest first, with the change from the month before.
  const table = useMemo(() => {
    if (monthly || points.length <= 14) return { byMonth: false, rows: [...points].reverse().map((p) => ({ ...p, change: null as number | null })) };
    const last = new Map<string, Point>();
    for (const p of points) last.set(p.x.slice(0, 7), p);
    const months = [...last.values()];
    return { byMonth: true, rows: months.map((p, i) => ({ ...p, change: i > 0 ? Math.round((p.y - months[i - 1].y) * 10) / 10 : null })).reverse() };
  }, [points, monthly]);

  const pad = { left: 40, right: 14, top: 12, bottom: 24 };
  const geo = useMemo(() => {
    const ys = points.map((p) => p.y);
    const lo = Math.min(...ys);
    const hi = Math.max(...ys);
    const span = Math.max(hi - lo, 10);
    const yMin = lo - span * 0.12;
    const yMax = hi + span * 0.12;
    const t = ticks(yMin, yMax).filter((v) => v >= yMin && v <= yMax);
    const xs = points.map((p) => new Date(p.x).getTime());
    const x0 = Math.min(...xs);
    const x1 = Math.max(...xs);
    const sx = (x: number) => pad.left + (x1 === x0 ? 0.5 : (x - x0) / (x1 - x0)) * (width - pad.left - pad.right);
    const sy = (y: number) => pad.top + (1 - (y - yMin) / (yMax - yMin)) * (height - pad.top - pad.bottom);
    const pts = points.map((p, i) => ({ x: sx(xs[i]), y: sy(p.y) }));
    return { t, sy, pts };
  }, [points, width, height, pad.left, pad.right, pad.top, pad.bottom]);

  if (points.length < 2) return <p className="text-small text-ink-soft">Not enough data yet.</p>;

  const path = geo.pts.map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
  const last = geo.pts.at(-1)!;
  const active = hover ?? null;

  const nearest = (clientX: number) => {
    const rect = box.current!.getBoundingClientRect();
    const x = ((clientX - rect.left) / rect.width) * width;
    let best = 0;
    geo.pts.forEach((p, i) => {
      if (Math.abs(p.x - x) < Math.abs(geo.pts[best].x - x)) best = i;
    });
    return best;
  };

  return (
    <div>
      <div ref={box} className="relative">
        <svg
          width="100%"
          height={height}
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={`${label}: from ${points[0].y}${unit} on ${fmtDate(points[0].x)} to ${points.at(-1)!.y}${unit} on ${fmtDate(points.at(-1)!.x)}.`}
          tabIndex={0}
          className="block touch-none outline-none focus-visible:ring-2 focus-visible:ring-brass"
          onPointerMove={(e) => setHover(nearest(e.clientX))}
          onPointerLeave={() => setHover(null)}
          onBlur={() => setHover(null)}
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft") setHover((h) => Math.max(0, (h ?? points.length) - 1));
            if (e.key === "ArrowRight") setHover((h) => Math.min(points.length - 1, (h ?? -1) + 1));
          }}
        >
          {geo.t.map((v) => (
            <g key={v}>
              <line x1={pad.left} x2={width - pad.right} y1={geo.sy(v)} y2={geo.sy(v)} stroke="var(--line)" strokeWidth={1} />
              <text x={pad.left - 8} y={geo.sy(v)} dy="0.32em" textAnchor="end" fontSize={11} fill="var(--ink-soft)">
                {v.toLocaleString("en-GB")}
              </text>
            </g>
          ))}
          <text x={pad.left} y={height - 6} fontSize={11} fill="var(--ink-soft)">
            {fmtDate(points[0].x)}
          </text>
          <text x={width - pad.right} y={height - 6} fontSize={11} fill="var(--ink-soft)" textAnchor="end">
            {fmtDate(points.at(-1)!.x)}
          </text>
          <path d={path} fill="none" stroke="var(--chart-line)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          {active !== null && (
            <line x1={geo.pts[active].x} x2={geo.pts[active].x} y1={pad.top} y2={height - pad.bottom} stroke="var(--ink-faint)" strokeWidth={1} />
          )}
          {(active === null ? [last] : [geo.pts[active]]).map((p, i) => (
            <circle key={i} cx={p.x} cy={p.y} r={4} fill="var(--chart-line)" stroke="var(--surface)" strokeWidth={2} />
          ))}
        </svg>
        {active !== null && (
          <div
            className="pointer-events-none absolute top-0 -translate-x-1/2 rounded-control border border-line-strong bg-surface px-2.5 py-1.5 text-small shadow-[var(--shadow-popover)]"
            style={{ left: `${(geo.pts[active].x / width) * 100}%` }}
          >
            <span className="tabular block font-semibold text-ink">
              {points[active].y.toLocaleString("en-GB")}
              {unit}
            </span>
            <span className="block text-caption text-ink-soft">{monthly ? fmtMonth(points[active].x) : long ? fmtFull(points[active].x) : fmtDay(points[active].x)}</span>
          </div>
        )}
      </div>
      <Disclosure title={<span className="text-caption font-normal text-ink-soft">Show as a table</span>} variant="quiet" className="mt-2 border-t-0">
        {/* A long series is read a month at a time (the last value of each month), in columns, inside its own scroll: a table of every week ran down the whole page. */}
        <table className="block max-h-56 overflow-y-auto text-small">
          <thead>
            <tr className="text-caption text-ink-soft">
              <th scope="col" className="pr-6 text-left font-normal">
                {table.byMonth ? "Month" : "Date"}
              </th>
              <th scope="col" className="pr-6 text-right font-normal">
                {label}
              </th>
              {table.byMonth && (
                <th scope="col" className="text-right font-normal">
                  Change
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {table.rows.map((p, i) => (
              <tr key={i} className="border-t border-line">
                <td className="py-1 pr-6">{table.byMonth ? fmtMonth(p.x) : fmtDate(p.x)}</td>
                <td className="tabular py-1 pr-6 text-right font-semibold">
                  {p.y.toLocaleString("en-GB")}
                  {unit}
                </td>
                {table.byMonth && <td className={`tabular py-1 text-right ${(p.change ?? 0) > 0 ? "text-good" : (p.change ?? 0) < 0 ? "text-blunder" : "text-ink-soft"}`}>{p.change === null ? "" : `${p.change > 0 ? "+" : p.change < 0 ? "−" : ""}${Math.abs(p.change).toLocaleString("en-GB")}`}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </Disclosure>
    </div>
  );
}
