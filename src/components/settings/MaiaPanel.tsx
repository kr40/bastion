"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Switch } from "@/components/ui/Switch";
import { uciToSan } from "@/lib/chess/position";
import { hostLabel, useHostInfo } from "@/lib/host";
import { FIELD_LABEL } from "@/components/ui/Text";

interface MaiaState {
  enabled: boolean;
  python: string;
  model: "maia3-5m" | "maia3-23m" | "maia3-79m";
  remoteUrl: string;
  hasRemoteToken: boolean;
  localAvailable: boolean;
  available: boolean;
}

const MODELS: { id: MaiaState["model"]; label: string }[] = [
  { id: "maia3-5m", label: "Small (5M, 21 MB): fastest, runs well without a graphics card" },
  { id: "maia3-23m", label: "Medium (23M, 92 MB): the default" },
  { id: "maia3-79m", label: "Large (79M, 316 MB): closest to real players, wants a graphics card" },
];

const AFTER_E4_E5 = "rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2";
const inputClass = "h-10 min-w-0 flex-1 rounded-control border border-line-strong bg-paper px-3 font-mono text-small outline-none focus:border-brass";

/** Maia-3, the human-like move model (PLAN-3 phase 29): local Python, optional remote GPU server, and a live test. */
export function MaiaPanel() {
  const host = hostLabel(useHostInfo());
  const [s, setS] = useState<MaiaState | null>(null);
  const [python, setPython] = useState("");
  const [remoteUrl, setRemoteUrl] = useState("");
  const [remoteToken, setRemoteToken] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [test, setTest] = useState<{ state: "idle" | "running" } | { state: "done"; text: string; ok: boolean }>({ state: "idle" });

  useEffect(() => {
    fetch("/api/maia")
      .then((r) => r.json() as Promise<MaiaState>)
      .then((v) => {
        setS(v);
        setPython(v.python);
        setRemoteUrl(v.remoteUrl ?? "");
      })
      .catch(() => {});
  }, []);

  const save = async (next: Record<string, unknown>) => {
    setError(null);
    const r = await fetch("/api/maia", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(next),
    });
    const body = (await r.json().catch(() => ({}))) as MaiaState & { error?: string };
    if (!r.ok) {
      setError(body.error ?? "Couldn't save.");
      return;
    }
    setS(body);
    setPython(body.python);
    setRemoteUrl(body.remoteUrl ?? "");
    if ("remoteToken" in next) setRemoteToken("");
    setTest({ state: "idle" });
  };

  const runTest = async () => {
    setTest({ state: "running" });
    const start = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
    const r = await fetch(`/api/maia?fen=${encodeURIComponent(start)}&moves=e2e4,e7e5&elo=700&top=3`)
      .then((x) => x.json() as Promise<{ moves?: { uci: string; p: number }[]; ms?: number; source?: "remote" | "local"; device?: string; error?: string }>)
      .catch(() => ({ error: "Couldn't reach Bastion's server." }) as { moves?: undefined; ms?: undefined; source?: undefined; device?: undefined; error: string });
    if (r.error || !r.moves) {
      setTest({ state: "done", ok: false, text: r.error ?? "Maia didn't answer." });
    } else {
      const where = r.source === "remote" ? `remote${r.device ? ` · ${r.device}` : ""}` : "local";
      setTest({
        state: "done",
        ok: true,
        text: `Working (${r.ms} ms, ${where}). After 1.e4 e5, 700-rated players: ${r.moves.map((m) => `${uciToSan(AFTER_E4_E5, m.uci) ?? m.uci} ${Math.round(m.p * 100)}%`).join(", ")}.`,
      });
    }
  };

  if (!s) return <p className="text-small text-ink-soft">Loading…</p>;

  const remoteChanged = remoteUrl.trim().replace(/\/+$/, "") !== (s.remoteUrl ?? "") || remoteToken.trim().length > 0;

  return (
    <div className="flex flex-col gap-5">
      <div className="border-y border-line">
        <Switch
          checked={s.enabled}
          onChange={(v) => save({ enabled: v })}
          label="Use Maia for human-like opponents"
          hint="Practice games can play like a person of any rating, and the analysis board gains a Human (Maia) tab"
        />
      </div>

      {/* Remote GPU server (optional, tried first with automatic local fallback) */}
      <form
        className="rounded-panel border border-line bg-surface-sunk/40 p-4"
        onSubmit={(e) => {
          e.preventDefault();
          const payload: Record<string, unknown> = { remoteUrl: remoteUrl.trim() };
          if (remoteToken.trim()) payload.remoteToken = remoteToken.trim();
          void save(payload);
        }}
      >
        <p className="text-small font-semibold text-ink">Remote Maia server (optional — e.g. your desktop GPU)</p>
        <p className="mt-1 text-caption text-ink-soft">
          When set, Bastion asks this server first and falls back to local CPU Maia automatically if your desktop is offline.
        </p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="maia-remote-url" className={`block ${FIELD_LABEL}`}>
              Server address
            </label>
            <input
              id="maia-remote-url"
              value={remoteUrl}
              onChange={(e) => setRemoteUrl(e.target.value)}
              placeholder="http://100.x.y.z:8766"
              spellCheck={false}
              className={`${inputClass} mt-1.5 w-full`}
            />
          </div>
          <div>
            <label htmlFor="maia-remote-token" className={`block ${FIELD_LABEL}`}>
              Access token {s.hasRemoteToken && <span className="font-normal text-ink-soft">(saved)</span>}
            </label>
            <input
              id="maia-remote-token"
              type="password"
              value={remoteToken}
              onChange={(e) => setRemoteToken(e.target.value)}
              placeholder={s.hasRemoteToken ? "Leave blank to keep saved token" : "Matches MAIA_SERVER_TOKEN"}
              spellCheck={false}
              autoComplete="off"
              className={`${inputClass} mt-1.5 w-full`}
            />
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button type="submit" variant="secondary" disabled={!remoteChanged}>
            Save remote server
          </Button>
          {s.remoteUrl && (
            <Button type="button" variant="quiet" onClick={() => void save({ remoteUrl: "", remoteToken: "" })}>
              Clear remote server
            </Button>
          )}
        </div>
        <p className="mt-3 text-caption text-ink-soft">
          Run on your GPU PC:{" "}
          <code className="rounded-[4px] bg-surface-sunk px-1.5 py-0.5 font-mono">
            python scripts/maia-server.py --http --host 0.0.0.0 --port 8766 --model maia3-79m
          </code>{" "}
          with <code className="rounded-[4px] bg-surface-sunk px-1.5 py-0.5 font-mono">MAIA_SERVER_TOKEN</code> set.
        </p>
      </form>

      {/* Local Maia fallback */}
      <div>
        <label htmlFor="maia-model" className={`block ${FIELD_LABEL}`}>
          Local Maia model (runs on {host})
        </label>
        <select
          id="maia-model"
          value={s.model}
          onChange={(e) => save({ model: e.target.value as MaiaState["model"] })}
          className="mt-1.5 h-10 w-full rounded-control border border-line bg-surface px-3 text-small"
        >
          {MODELS.map((m) => (
            <option key={m.id} value={m.id}>
              {m.label}
            </option>
          ))}
        </select>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save({ python });
        }}
      >
        <label htmlFor="maia-python" className={`block ${FIELD_LABEL}`}>
          Local Python in the Maia environment (path on {host})
        </label>
        <div className="mt-1.5 flex gap-2">
          <input id="maia-python" value={python} onChange={(e) => setPython(e.target.value)} spellCheck={false} className={inputClass} />
          <Button
            type="submit"
            variant="secondary"
            disabled={python === s.python || (!python.trim().toLowerCase().endsWith(".exe") && !/\/python(\d+(\.\d+)*)?$/i.test(python.trim()))}
          >
            Save
          </Button>
        </div>
        <p className="mt-1.5 text-small text-ink-soft">
          {s.localAvailable
            ? "Local Python found."
            : s.remoteUrl
              ? "Local Python not installed here — using the remote server only."
              : s.enabled
                ? "Not found at this path. Point this to the Python executable inside your local Maia-3 virtual environment, or configure a remote server above."
                : "Maia is switched off."}
        </p>
      </form>

      {error && <p className="text-small text-blunder">{error}</p>}

      <div className="flex flex-wrap items-center gap-3">
        <Button variant="secondary" onClick={runTest} disabled={!s.available || test.state === "running"}>
          {test.state === "running" ? "Testing… (starting takes a few seconds)" : "Test Maia"}
        </Button>
        {test.state === "done" && (
          <p role="status" className={`text-small ${test.ok ? "text-ink-soft" : "text-blunder"}`}>
            {test.text}
          </p>
        )}
      </div>
    </div>
  );
}
