"use client";

import { Search } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { DEPTH_CHOICES, type LocalEngine, validateLocal } from "@/lib/engine/config";
import { hostLabel, useHostInfo } from "@/lib/host";
import { FIELD_LABEL } from "@/components/ui/Text";

const inputClass = "h-10 w-full rounded-control border border-line-strong bg-paper px-3 text-small outline-none placeholder:text-ink-faint focus:border-brass";

export type ProbeState = { kind: "idle" } | { kind: "testing" } | { kind: "ok"; name: string } | { kind: "error"; message: string };

/** Starts the program once and asks for its UCI name. */
export async function probeLocal(path: string): Promise<ProbeState> {
  const res = await fetch("/api/engines/local", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "test", path }) });
  const data = (await res.json().catch(() => ({}))) as { name?: string | null; error?: string };
  return res.ok ? { kind: "ok", name: data.name ?? "a UCI engine" } : { kind: "error", message: data.error ?? "That didn't work." };
}

export function ProbeStatus({ state }: { state: ProbeState }) {
  if (state.kind === "idle") return null;
  if (state.kind === "testing") return <span className="mt-1.5 block text-small text-ink-soft">Starting the program…</span>;
  if (state.kind === "ok") return <span className="mt-1.5 block text-small text-good">Works: {state.name}.</span>;
  return <span className="mt-1.5 block text-small text-blunder">{state.message}</span>;
}

/** Add or edit a UCI engine on the computer Bastion runs on. */
export function LocalEngineForm({ initial, isNew, onSave, onCancel }: { initial: LocalEngine; isNew: boolean; onSave: (e: LocalEngine, makeActive: boolean) => void; onCancel: () => void }) {
  const host = hostLabel(useHostInfo());
  const [form, setForm] = useState({ ...initial, threads: initial.threads?.toString() ?? "", hashMb: initial.hashMb?.toString() ?? "", syzygy: initial.syzygy ?? "" });
  const [error, setError] = useState<string | null>(null);
  const [probe, setProbe] = useState<ProbeState>({ kind: "idle" });
  const [found, setFound] = useState<string[] | null>(null);
  const [finding, setFinding] = useState(false);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    setForm({ ...form, [k]: e.target.value });
    setError(null);
    if (k === "path") setProbe({ kind: "idle" });
  };
  const parse = () => {
    const r = validateLocal({ ...form, depth: Number(form.depth) });
    if (!r.ok) setError(r.error);
    return r.ok ? r.value : null;
  };
  const test = async (path = form.path) => {
    setProbe({ kind: "testing" });
    const r = await probeLocal(path);
    setProbe(r);
    if (r.kind === "ok") setForm((f) => (f.name.trim() ? f : { ...f, name: r.name.slice(0, 40) }));
  };
  const p = "loc";

  return (
    <form
      className="mt-4 rounded-panel border border-line-strong bg-surface p-5"
      onSubmit={(e) => {
        e.preventDefault();
        const v = parse();
        if (v) onSave(v, isNew);
      }}
    >
      <h3 className="text-h3">{isNew ? `Add an engine on ${host}` : `Edit ${initial.name}`}</h3>
      <p className="mt-1 max-w-[60ch] text-small text-ink-soft">
        Any UCI engine works: Stockfish, Lc0, Berserk, Komodo, and others. Enter a path on <strong className="font-semibold text-ink">{host}</strong> (where Bastion is running), not on the PC you are browsing from. To run an engine on another PC, add a remote engine bridge instead.
      </p>

      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label htmlFor={`${p}-path`} className={`block ${FIELD_LABEL}`}>
            Engine program
          </label>
          <p className="text-caption text-ink-soft">The full path, for example C:\Engines\stockfish\stockfish-windows-x86-64-avx2.exe</p>
          <div className="mt-1.5 flex gap-2">
            <input id={`${p}-path`} className={`${inputClass} font-mono`} value={form.path} onChange={set("path")} spellCheck={false} autoCapitalize="off" />
            <Button type="button" variant="secondary" disabled={!form.path.trim() || probe.kind === "testing"} onClick={() => test()}>
              Test
            </Button>
          </div>
          <ProbeStatus state={probe} />
          <button
            type="button"
            disabled={finding}
            onClick={async () => {
              setFinding(true);
              try {
                const r = await fetch("/api/engines/local?find=1").then((x) => x.json());
                setFound((r.paths as string[]) ?? []);
              } finally {
                setFinding(false);
              }
            }}
            className="mt-1.5 inline-flex items-center gap-1 text-caption font-semibold text-brass-text hover:underline"
          >
            <Search aria-hidden className="size-3.5" />
            {finding ? "Looking…" : `Look for engines on ${host}`}
          </button>
          {found && (
            <div className="mt-2">
              {found.length === 0 ? (
                <p className="text-caption text-ink-soft">None found in the usual places (the PATH, Downloads, Desktop, Documents, Program Files). Paste the path instead.</p>
              ) : (
                <ul className="flex flex-col gap-1">
                  {found.map((f) => (
                    <li key={f}>
                      <button
                        type="button"
                        onClick={() => {
                          setForm({ ...form, path: f });
                          setFound(null);
                          void test(f);
                        }}
                        className="w-full truncate rounded-control px-2 py-1 text-left font-mono text-caption hover:bg-surface-sunk"
                      >
                        {f}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
        <div>
          <label htmlFor={`${p}-name`} className={`block ${FIELD_LABEL}`}>
            Name
          </label>
          <input id={`${p}-name`} className={`${inputClass} mt-1.5`} value={form.name} onChange={set("name")} placeholder="Stockfish 17" maxLength={40} />
        </div>
        <div>
          <label htmlFor={`${p}-depth`} className={`block ${FIELD_LABEL}`}>
            How deep to analyze
          </label>
          <select id={`${p}-depth`} className={`${inputClass} mt-1.5`} value={form.depth} onChange={set("depth")}>
            {DEPTH_CHOICES.map((d) => (
              <option key={d} value={d}>
                Depth {d}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor={`${p}-threads`} className={`block ${FIELD_LABEL}`}>
            Threads
          </label>
          <input id={`${p}-threads`} inputMode="numeric" className={`${inputClass} mt-1.5`} value={form.threads} onChange={set("threads")} placeholder="Engine default" />
        </div>
        <div>
          <label htmlFor={`${p}-hash`} className={`block ${FIELD_LABEL}`}>
            Hash (MB)
          </label>
          <input id={`${p}-hash`} inputMode="numeric" className={`${inputClass} mt-1.5`} value={form.hashMb} onChange={set("hashMb")} placeholder="Engine default" />
        </div>
        <div className="sm:col-span-2">
          <label htmlFor={`${p}-syzygy`} className={`block ${FIELD_LABEL}`}>
            Endgame tablebase folder
          </label>
          <p className="text-caption text-ink-soft">Optional. A folder of Syzygy files on {host}; the engine then plays endgames perfectly.</p>
          <input id={`${p}-syzygy`} className={`${inputClass} mt-1.5 font-mono`} value={form.syzygy} onChange={set("syzygy")} placeholder="C:\Tablebases\syzygy" spellCheck={false} />
        </div>
      </div>

      {error && <p className="mt-4 text-small text-blunder">{error}</p>}
      <div className="mt-5 flex flex-wrap gap-2">
        <Button type="submit" variant="primary">
          {isNew ? "Save and use this engine" : "Save changes"}
        </Button>
        <Button type="button" variant="quiet" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
