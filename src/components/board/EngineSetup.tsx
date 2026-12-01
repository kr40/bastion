"use client";

import { Settings2 } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { type AnalysisMode, ModeSelect } from "@/components/analysis/EngineExtras";
import { type EngineChoice, invalidateEngineSettings, listEngines, loadEngineSettings } from "@/lib/engine/active";
import type { EngineSettings } from "@/lib/engine/config";
import { hostLabel, useHostInfo } from "@/lib/host";

/** How the engine works on a game screen: how long it thinks and how many lines it shows. Kept on this device. */
export interface EngineSetupState {
  mode: AnalysisMode;
  lines: number;
}

const KEY = "outpost:engine-setup";
const START: EngineSetupState = { mode: "auto", lines: 3 };

function read(): EngineSetupState {
  try {
    const j = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<EngineSetupState> | null;
    const lines = Number(j?.lines);
    const mode = typeof j?.mode === "string" && /^(auto|infinite|d\d{1,2}|t\d{1,3})$/.test(j.mode) ? (j.mode as AnalysisMode) : START.mode;
    return { mode, lines: Number.isInteger(lines) && lines >= 1 && lines <= 5 ? lines : START.lines };
  } catch {
    return START;
  }
}

/**
 * The engine's set-up for the game screens, the same on all of them: what was chosen on one game is
 * what the next one opens with. "again" changes when another engine is chosen, so the position on
 * screen is looked at afresh by the new one.
 */
export function useEngineSetup() {
  const [setup, setSetup] = useState<EngineSetupState>(START);
  const [again, setAgain] = useState(0);
  // Read after the first paint: the server cannot know what this device chose.
  useEffect(() => {
    const t = setTimeout(() => setSetup(read()), 0);
    return () => clearTimeout(t);
  }, []);
  const change = (next: Partial<EngineSetupState>) =>
    setSetup((s) => {
      const value = { ...s, ...next };
      try {
        localStorage.setItem(KEY, JSON.stringify(value));
      } catch {}
      return value;
    });
  return { ...setup, change, again, engineChanged: () => setAgain((n) => n + 1) };
}

/**
 * The gear beside the engine's line on a game screen: which engine is working (the one built into
 * the browser, a program on the Bastion host, or a remote bridge), how long it thinks, and how many
 * lines it shows. It opens over the page, so nothing under it moves. The engine chosen here is the
 * app's engine everywhere, the same choice as in Settings.
 */
export function EngineSetup({ mode, lines, onChange, onEngine, disabled }: { mode: AnalysisMode; lines: number; onChange: (next: Partial<EngineSetupState>) => void; /** Another engine was chosen. */ onEngine: () => void; disabled?: boolean }) {
  const host = hostLabel(useHostInfo());
  const whereLabel: Record<EngineChoice["kind"], string> = {
    browser: "In this browser",
    local: `On ${host}`,
    remote: "Remote bridge",
  };
  const [open, setOpen] = useState(false);
  const [choices, setChoices] = useState<EngineChoice[]>([]);
  const [settings, setSettings] = useState<EngineSettings | null>(null);
  const [error, setError] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    let live = true;
    void Promise.all([listEngines(), loadEngineSettings()]).then(([c, s]) => {
      if (!live) return;
      setChoices(c);
      setSettings(s);
    });
    const away = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", key);
    return () => {
      live = false;
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", key);
    };
  }, [open]);

  const choose = async (engineId: string) => {
    if (!settings || settings.active === engineId) return;
    setError(null);
    const res = await fetch("/api/settings/engines", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...settings, active: engineId }) }).catch(() => null);
    if (!res?.ok) return setError("That engine couldn't be chosen.");
    setSettings((await res.json()) as EngineSettings);
    invalidateEngineSettings();
    onEngine();
  };

  return (
    <div ref={box} className="relative shrink-0">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        aria-label="Engine settings"
        title="Engine settings: which engine, how long it thinks, how many lines"
        onClick={() => setOpen((o) => !o)}
        className={`grid size-8 place-items-center rounded-control ${open ? "bg-surface-sunk text-ink" : "text-ink-soft hover:bg-surface-sunk hover:text-ink"}`}
      >
        <Settings2 aria-hidden className="size-4" />
      </button>
      {open && (
        <div id={id} role="group" aria-label="Engine settings" className="animate-pop absolute right-0 top-9 z-30 w-72 rounded-panel border border-line-strong bg-surface p-3 shadow-[var(--shadow-popover)]">
          <p className="text-caption font-semibold text-ink-soft">Engine</p>
          <ul className="mt-1">
            {choices.map((c) => {
              const on = settings?.active === c.id;
              return (
                <li key={c.id}>
                  <button type="button" role="radio" aria-checked={on} onClick={() => void choose(c.id)} className={`flex w-full items-center gap-2 rounded-control px-2 py-1.5 text-left text-small hover:bg-surface-sunk ${on ? "font-semibold" : ""}`}>
                    <span aria-hidden className={`size-2.5 shrink-0 rounded-full border ${on ? "border-brass bg-brass" : "border-line-strong"}`} />
                    <span className="min-w-0 flex-1 truncate">{c.name}</span>
                    <span className="shrink-0 text-caption font-normal text-ink-soft">{whereLabel[c.kind]}</span>
                  </button>
                </li>
              );
            })}
          </ul>
          {error && (
            <p role="alert" className="mt-1 text-caption text-blunder">
              {error}
            </p>
          )}
          <div className="mt-3 flex items-center justify-between gap-2">
            <span className="text-caption font-semibold text-ink-soft">Thinks</span>
            <ModeSelect value={mode} onChange={(m) => onChange({ mode: m })} disabled={disabled} />
          </div>
          <div className="mt-2 flex items-center justify-between gap-2">
            <label htmlFor={`${id}-lines`} className="text-caption font-semibold text-ink-soft">
              Lines
            </label>
            <select id={`${id}-lines`} value={lines} onChange={(e) => onChange({ lines: Number(e.target.value) })} disabled={disabled} className="h-8 rounded-control border border-line-strong bg-paper px-1.5 text-small outline-none focus:border-brass disabled:opacity-50">
              {[1, 2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </div>
          <p className="mt-3 text-caption text-ink-soft">Other engines are added in Settings, under Engines.</p>
        </div>
      )}
    </div>
  );
}
