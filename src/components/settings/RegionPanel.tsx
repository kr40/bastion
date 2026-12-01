"use client";

import { useEffect, useMemo, useState } from "react";
import { COUNTRIES, type Region, guessCountry } from "@/lib/region";

const field = "h-10 w-full max-w-sm rounded-control border border-line-strong bg-paper px-3 text-small outline-none focus:border-brass";

const store = (r: Region) => fetch("/api/region", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(r) }).catch(() => null);

/**
 * Your country and time zone (PLAN-6). The country sets the currency of book prices and the shop that
 * is linked; the time zone sets what "today" means for your games and your streak. Used in Settings,
 * and in setup with `compact`, where it arrives filled in from this device.
 */
export function RegionPanel({ compact = false, onSaved }: { compact?: boolean; onSaved?: (r: Region) => void }) {
  const [region, setRegion] = useState<Region | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const zones = useMemo(() => {
    try {
      return Intl.supportedValuesOf("timeZone");
    } catch {
      return [] as string[];
    }
  }, []);

  useEffect(() => {
    let live = true;
    const device = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
    fetch("/api/region")
      .then((r) => r.json())
      .then((stored: Region | null) => {
        if (!live) return;
        // Nothing stored yet: what this device says, kept at once so the rest of the app can use it.
        if (stored) return setRegion(stored);
        const guess = { country: guessCountry(device), timeZone: device };
        setRegion(guess);
        void store(guess).then((r) => r?.ok && onSaved?.(guess));
      })
      .catch(() => live && setRegion({ country: guessCountry(device), timeZone: device }));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const save = async (next: Region) => {
    setRegion(next);
    const r = await store(next);
    if (r?.ok) onSaved?.(next);
    setNote(r?.ok ? "Saved." : "Couldn't save that. Try again.");
  };

  if (!region) return <div className="skeleton h-10 w-full max-w-sm" />;
  return (
    <div className={`flex flex-col gap-4 ${compact ? "" : "text-small"}`}>
      <label className="block">
        <span className="block text-small font-semibold">Country</span>
        <select value={region.country} onChange={(e) => void save({ ...region, country: e.target.value })} className={`mt-1.5 ${field}`}>
          {COUNTRIES.map((c) => (
            <option key={c.code} value={c.code}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      <label className="block">
        <span className="block text-small font-semibold">Time zone</span>
        <select value={region.timeZone} onChange={(e) => void save({ ...region, timeZone: e.target.value })} className={`mt-1.5 ${field}`}>
          {!zones.includes(region.timeZone) && <option value={region.timeZone}>{region.timeZone}</option>}
          {zones.map((z) => (
            <option key={z} value={z}>
              {z.replace(/_/g, " ")}
            </option>
          ))}
        </select>
      </label>
      {!compact && (
        <label className="block">
          <span className="block text-small font-semibold">Clock</span>
          <select value={region.clock === "12" ? "12" : "24"} onChange={(e) => void save({ ...region, clock: e.target.value === "12" ? "12" : "24" })} className={`mt-1.5 ${field}`}>
            <option value="24">24-hour (19:30)</option>
            <option value="12">12-hour (7:30 pm)</option>
          </select>
        </label>
      )}
      {note && (
        <p role="status" className="text-small text-ink-soft">
          {note}
        </p>
      )}
    </div>
  );
}
