"use client";

import { Check, Copy, Cpu, HardDrive, KeyRound, Pencil, Plus, Server, Trash2, Wifi, WifiOff } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { Button } from "@/components/ui/Button";
import { invalidateEngineSettings } from "@/lib/engine/active";
import { BROWSER_DEPTH, DEPTH_CHOICES, type EngineServer, type EngineSettings, type LocalEngine, validateServer } from "@/lib/engine/config";
import { connectRemoteEngine } from "@/lib/engine/remote";
import { hostLabel, useHostInfo } from "@/lib/host";
import { LocalEngineForm, type ProbeState, ProbeStatus, probeLocal } from "./LocalEngineForm";
import { FIELD_LABEL } from "@/components/ui/Text";

type TestState =
  | { kind: "idle" }
  | { kind: "testing" }
  | { kind: "ok"; engine: string; ms: number }
  | { kind: "error"; message: string };

async function testServer(server: EngineServer): Promise<TestState> {
  const started = performance.now();
  try {
    const engine = await connectRemoteEngine(server);
    const name = engine.name ?? "UCI engine";
    // A short search proves the engine actually analyses, not just connects.
    await engine.analyse("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1", { depth: 8 });
    engine.destroy();
    return { kind: "ok", engine: name, ms: Math.round(performance.now() - started) };
  } catch (e) {
    return { kind: "error", message: (e as Error).message };
  }
}

function newId() {
  return `srv-${crypto.getRandomValues(new Uint32Array(2)).join("").slice(0, 12)}`;
}

function newToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function EngineSettingsPanel() {
  const host = hostLabel(useHostInfo());
  const [settings, setSettings] = useState<EngineSettings | null>(null);
  const [tests, setTests] = useState<Record<string, TestState>>({});
  const [editing, setEditing] = useState<EngineServer | null>(null);
  const [editingLocal, setEditingLocal] = useState<LocalEngine | null>(null);
  const [probes, setProbes] = useState<Record<string, ProbeState>>({});
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/settings/engines")
      .then((r) => r.json())
      .then((s: EngineSettings) => setSettings({ ...s, locals: s.locals ?? [] }))
      .catch(() => setSettings({ active: "browser", servers: [], locals: [] }));
  }, []);

  const save = async (next: EngineSettings) => {
    setSaveError(null);
    const res = await fetch("/api/settings/engines", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(next),
    });
    if (!res.ok) {
      setSaveError(((await res.json().catch(() => ({}))) as { error?: string }).error ?? "Couldn't save.");
      return false;
    }
    setSettings((await res.json()) as EngineSettings);
    invalidateEngineSettings();
    return true;
  };

  const runTest = async (server: EngineServer) => {
    setTests((t) => ({ ...t, [server.id]: { kind: "testing" } }));
    const result = await testServer(server);
    setTests((t) => ({ ...t, [server.id]: result }));
  };

  if (!settings) {
    return (
      <div className="flex flex-col gap-3" aria-busy aria-label="Loading engine settings">
        <div className="skeleton h-20 w-full" />
        <div className="skeleton h-20 w-full" />
      </div>
    );
  }

  return (
    <div>
      <fieldset>
        <legend className="sr-only">Engine used for analysis</legend>
        <ul className="flex flex-col gap-2">
          <EngineOption
            checked={settings.active === "browser"}
            onSelect={() => save({ ...settings, active: "browser" })}
            title="Built-in engine"
            detail={`Stockfish 19 lite, running in this browser. Works everywhere with no setup; checks to depth ${BROWSER_DEPTH}.`}
            icon={<Cpu aria-hidden className="size-4" />}
          />
          {settings.locals.map((l) => {
            const probe = probes[l.id] ?? { kind: "idle" };
            return (
              <EngineOption
                key={l.id}
                checked={settings.active === l.id}
                onSelect={() => save({ ...settings, active: l.id })}
                title={l.name}
                detail={
                  <>
                    <span className="break-all font-mono text-caption">{l.path}</span>
                    <span className="block text-caption">
                      On {host} (Bastion host). Depth {l.depth}
                      {l.threads ? `, ${l.threads} threads` : ""}
                      {l.hashMb ? `, ${l.hashMb} MB hash` : ""}
                      {l.syzygy ? ", with tablebases" : ""}
                    </span>
                  </>
                }
                icon={<HardDrive aria-hidden className="size-4" />}
                status={<ProbeStatus state={probe} />}
                actions={
                  confirmRemove === l.id ? (
                    <span className="flex items-center gap-1 text-small">
                      Remove {l.name}?
                      <Button
                        variant="quiet"
                        onClick={async () => {
                          await fetch("/api/engines/local", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "stop", id: l.id }) }).catch(() => {});
                          await save({ ...settings, active: settings.active === l.id ? "browser" : settings.active, locals: settings.locals.filter((x) => x.id !== l.id) });
                          setConfirmRemove(null);
                        }}
                      >
                        Remove
                      </Button>
                      <Button variant="quiet" onClick={() => setConfirmRemove(null)}>
                        Keep
                      </Button>
                    </span>
                  ) : (
                    <span className="flex items-center gap-1">
                      <Button
                        variant="quiet"
                        disabled={probe.kind === "testing"}
                        icon={<Wifi aria-hidden className="size-4" />}
                        onClick={async () => {
                          setProbes((t) => ({ ...t, [l.id]: { kind: "testing" } }));
                          const r = await probeLocal(l.path);
                          setProbes((t) => ({ ...t, [l.id]: r }));
                        }}
                      >
                        {probe.kind === "testing" ? "Testing…" : "Test"}
                      </Button>
                      <Button variant="quiet" onClick={() => setEditingLocal(l)} icon={<Pencil aria-hidden className="size-4" />}>
                        Edit
                      </Button>
                      <Button variant="quiet" onClick={() => setConfirmRemove(l.id)} icon={<Trash2 aria-hidden className="size-4" />}>
                        Remove
                      </Button>
                    </span>
                  )
                }
              />
            );
          })}
          {settings.servers.map((s) => {
            const test = tests[s.id] ?? { kind: "idle" };
            return (
              <EngineOption
                key={s.id}
                checked={settings.active === s.id}
                onSelect={() => save({ ...settings, active: s.id })}
                title={s.name}
                detail={
                  <>
                    <span className="font-mono text-caption">{s.url}</span>
                    <span className="block text-caption">
                      Depth {s.depth}
                      {s.threads ? `, ${s.threads} threads` : ""}
                      {s.hashMb ? `, ${s.hashMb} MB hash` : ""}
                    </span>
                  </>
                }
                icon={<Server aria-hidden className="size-4" />}
                status={<TestStatus state={test} />}
                actions={
                  confirmRemove === s.id ? (
                    <span className="flex items-center gap-1 text-small">
                      Remove {s.name}?
                      <Button
                        variant="quiet"
                        onClick={async () => {
                          await save({
                            ...settings,
                            active: settings.active === s.id ? "browser" : settings.active,
                            servers: settings.servers.filter((x) => x.id !== s.id),
                          });
                          setConfirmRemove(null);
                        }}
                      >
                        Remove
                      </Button>
                      <Button variant="quiet" onClick={() => setConfirmRemove(null)}>
                        Keep
                      </Button>
                    </span>
                  ) : (
                    <span className="flex items-center gap-1">
                      <Button variant="quiet" onClick={() => runTest(s)} disabled={test.kind === "testing"} icon={<Wifi aria-hidden className="size-4" />}>
                        {test.kind === "testing" ? "Testing…" : "Test"}
                      </Button>
                      <Button variant="quiet" onClick={() => setEditing(s)} icon={<Pencil aria-hidden className="size-4" />}>
                        Edit
                      </Button>
                      <Button variant="quiet" onClick={() => setConfirmRemove(s.id)} icon={<Trash2 aria-hidden className="size-4" />}>
                        Remove
                      </Button>
                    </span>
                  )
                }
              />
            );
          })}
        </ul>
      </fieldset>
      {saveError && <p className="mt-3 text-small text-blunder">{saveError}</p>}

      {editingLocal ? (
        <LocalEngineForm
          initial={editingLocal}
          isNew={!settings.locals.some((l) => l.id === editingLocal.id)}
          onCancel={() => setEditingLocal(null)}
          onSave={async (local, makeActive) => {
            const exists = settings.locals.some((l) => l.id === local.id);
            const locals = exists ? settings.locals.map((l) => (l.id === local.id ? local : l)) : [...settings.locals, local];
            const ok = await save({ ...settings, locals, active: makeActive ? local.id : settings.active });
            if (ok) {
              // A changed program or tablebase folder takes effect on the next start.
              await fetch("/api/engines/local", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "stop", id: local.id }) }).catch(() => {});
              setEditingLocal(null);
              setProbes((t) => ({ ...t, [local.id]: { kind: "idle" } }));
            }
          }}
        />
      ) : editing ? (
        <ServerForm
          initial={editing}
          isNew={!settings.servers.some((s) => s.id === editing.id)}
          onCancel={() => setEditing(null)}
          onSave={async (server, makeActive) => {
            const exists = settings.servers.some((s) => s.id === server.id);
            const servers = exists ? settings.servers.map((s) => (s.id === server.id ? server : s)) : [...settings.servers, server];
            const ok = await save({ ...settings, servers, active: makeActive ? server.id : settings.active });
            if (ok) {
              setEditing(null);
              setTests((t) => ({ ...t, [server.id]: { kind: "idle" } }));
            }
          }}
        />
      ) : (
        <div className="mt-4 flex flex-wrap gap-2">
          <Button
            variant="secondary"
            icon={<Plus aria-hidden className="size-4" />}
            onClick={() => setEditingLocal({ id: newId().replace("srv-", "loc-"), name: "", path: "", depth: 24 })}
            disabled={settings.locals.length >= 10}
          >
            Add engine on {host}
          </Button>
          <Button
            variant="secondary"
            icon={<Plus aria-hidden className="size-4" />}
            onClick={() => setEditing({ id: newId(), name: "", url: "ws://", token: "", depth: 24 })}
            disabled={settings.servers.length >= 10}
          >
            Add remote engine bridge (another PC)
          </Button>
        </div>
      )}
    </div>
  );
}

function EngineOption({
  checked,
  onSelect,
  title,
  detail,
  icon,
  status,
  actions,
}: {
  checked: boolean;
  onSelect: () => void;
  title: string;
  detail: React.ReactNode;
  icon: React.ReactNode;
  status?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  const id = useId();
  return (
    <li
      className={`rounded-panel border px-4 py-3.5 transition-colors ${
        checked ? "border-brass bg-surface" : "border-line hover:border-line-strong"
      }`}
    >
      <div className="flex items-start gap-3">
        <input
          id={id}
          type="radio"
          name="active-engine"
          checked={checked}
          onChange={onSelect}
          className="mt-1.5 size-4 shrink-0 accent-[var(--brass)]"
        />
        <label htmlFor={id} className="min-w-0 flex-1 cursor-pointer">
          <span className="flex items-center gap-2 text-body font-semibold">
            <span className="text-ink-soft">{icon}</span>
            {title}
            {checked && <span className="rounded-full bg-brass-wash px-2 py-0.5 text-caption font-semibold text-brass-text">In use</span>}
          </span>
          <span className="mt-0.5 block text-small text-ink-soft">{detail}</span>
          {status}
        </label>
      </div>
      {actions && <div className="mt-2 flex flex-wrap justify-end">{actions}</div>}
    </li>
  );
}

function TestStatus({ state }: { state: TestState }) {
  if (state.kind === "idle") return null;
  if (state.kind === "testing") return <span className="mt-1.5 block text-small text-ink-soft">Connecting…</span>;
  if (state.kind === "ok")
    return (
      <span className="mt-1.5 flex items-center gap-1.5 text-small text-good">
        <Wifi aria-hidden className="size-4" />
        Connected to {state.engine} in {(state.ms / 1000).toFixed(1)}s
      </span>
    );
  return (
    <span className="mt-1.5 flex items-start gap-1.5 text-small text-blunder">
      <WifiOff aria-hidden className="mt-0.5 size-4 shrink-0" />
      {state.message}
    </span>
  );
}

function Field({ label, hint, children, htmlFor }: { label: string; hint?: string; children: React.ReactNode; htmlFor: string }) {
  return (
    <div>
      <label htmlFor={htmlFor} className={`block ${FIELD_LABEL}`}>
        {label}
      </label>
      {hint && <p className="text-caption text-ink-soft">{hint}</p>}
      <div className="mt-1.5">{children}</div>
    </div>
  );
}

const inputClass =
  "h-10 w-full rounded-control border border-line-strong bg-paper px-3 text-small outline-none placeholder:text-ink-faint focus:border-brass";

function ServerForm({
  initial,
  isNew,
  onSave,
  onCancel,
}: {
  initial: EngineServer;
  isNew: boolean;
  onSave: (s: EngineServer, makeActive: boolean) => void;
  onCancel: () => void;
}) {
  const [form, setForm] = useState({
    ...initial,
    threads: initial.threads?.toString() ?? "",
    hashMb: initial.hashMb?.toString() ?? "",
  });
  const [error, setError] = useState<string | null>(null);
  const [test, setTest] = useState<TestState>({ kind: "idle" });
  const [showToken, setShowToken] = useState(isNew);
  const [copied, setCopied] = useState(false);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    setForm({ ...form, [k]: e.target.value });
    setError(null);
    setTest({ kind: "idle" });
  };

  const parse = () => {
    const r = validateServer({ ...form, depth: Number(form.depth) });
    if (!r.ok) setError(r.error);
    return r.ok ? r.value : null;
  };

  let host = "<tailscale-ip>";
  let port = "8765";
  try {
    const u = new URL(form.url);
    if (u.hostname) host = u.hostname;
    if (u.port) port = u.port;
  } catch {}
  const token = form.token || "<token>";
  const command = `ENGINE_BRIDGE_TOKEN=${token} node engine-bridge.mjs --host ${host} --port ${port} -- /path/to/stockfish`;
  const p = "fld";

  return (
    <form
      className="mt-4 rounded-panel border border-line-strong bg-surface p-5"
      onSubmit={(e) => {
        e.preventDefault();
        const s = parse();
        if (s) onSave(s, isNew);
      }}
    >
      <h3 className="text-h3">{isNew ? "Add an engine server" : `Edit ${initial.name}`}</h3>
      <p className="mt-1 max-w-[60ch] text-small text-ink-soft">
        Run the Bastion engine bridge on the computer with the engine, then enter its address here. Your browser connects to
        it directly, so this device must be able to reach it (for example over Tailscale).
      </p>

      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <Field label="Name" htmlFor={`${p}-name`}>
          <input id={`${p}-name`} className={inputClass} value={form.name} onChange={set("name")} placeholder="Home PC" maxLength={40} />
        </Field>
        <Field label="Address" htmlFor={`${p}-url`}>
          <input
            id={`${p}-url`}
            className={`${inputClass} font-mono`}
            value={form.url}
            onChange={set("url")}
            placeholder="ws://100.101.102.103:8765"
            spellCheck={false}
            autoCapitalize="off"
          />
        </Field>
        <Field label="Access token" hint="The same secret the bridge uses. At least 16 characters." htmlFor={`${p}-token`}>
          <div className="flex gap-2">
            <input
              id={`${p}-token`}
              type={showToken ? "text" : "password"}
              className={`${inputClass} font-mono`}
              value={form.token}
              onChange={set("token")}
              spellCheck={false}
              autoComplete="off"
            />
            <Button type="button" variant="secondary" onClick={() => setShowToken((v) => !v)}>
              {showToken ? "Hide" : "Show"}
            </Button>
          </div>
          <button
            type="button"
            onClick={() => {
              setForm({ ...form, token: newToken() });
              setShowToken(true);
            }}
            className="mt-1.5 inline-flex items-center gap-1 text-caption font-semibold text-brass-text hover:underline"
          >
            <KeyRound aria-hidden className="size-3.5" />
            Make a new token
          </button>
        </Field>
        <Field label="How deep to analyze" hint="Deeper is stronger but slower." htmlFor={`${p}-depth`}>
          <select id={`${p}-depth`} className={inputClass} value={form.depth} onChange={set("depth")}>
            {DEPTH_CHOICES.map((d) => (
              <option key={d} value={d}>
                Depth {d}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Threads" hint="Optional. CPU threads the engine may use." htmlFor={`${p}-threads`}>
          <input id={`${p}-threads`} inputMode="numeric" className={inputClass} value={form.threads} onChange={set("threads")} placeholder="Engine default" />
        </Field>
        <Field label="Hash (MB)" hint="Optional. Memory for the engine's search." htmlFor={`${p}-hash`}>
          <input id={`${p}-hash`} inputMode="numeric" className={inputClass} value={form.hashMb} onChange={set("hashMb")} placeholder="Engine default" />
        </Field>
      </div>

      <div className="mt-5 rounded-panel border border-line bg-paper p-4">
        <p className="text-small font-semibold">Start the bridge on that computer</p>
        <p className="mt-1 text-caption text-ink-soft">
          Copy <span className="font-mono">engine-bridge/engine-bridge.mjs</span> from this project to the machine (Node 18 or newer),
          then run this, replacing the engine path. On Windows PowerShell, set the token first with{" "}
          <span className="font-mono">$env:ENGINE_BRIDGE_TOKEN=&quot;…&quot;</span>.
        </p>
        <div className="mt-2 flex items-start gap-2">
          <code className="block min-w-0 flex-1 overflow-x-auto whitespace-pre rounded-control border border-line bg-surface px-3 py-2 font-mono text-caption">
            {command}
          </code>
          <button
            type="button"
            aria-label="Copy command"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(command);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              } catch {}
            }}
            className="grid size-9 shrink-0 place-items-center rounded-control text-ink-soft hover:bg-surface-sunk hover:text-ink"
          >
            {copied ? <Check aria-hidden className="size-4 text-good" /> : <Copy aria-hidden className="size-4" />}
          </button>
        </div>
      </div>

      {error && <p className="mt-4 text-small text-blunder">{error}</p>}
      <div className="mt-4">
        <TestStatus state={test} />
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button type="submit" variant="primary">
          {isNew ? "Save and use this engine" : "Save changes"}
        </Button>
        <Button
          type="button"
          variant="secondary"
          disabled={test.kind === "testing"}
          icon={<Wifi aria-hidden className="size-4" />}
          onClick={async () => {
            const s = parse();
            if (!s) return;
            setTest({ kind: "testing" });
            setTest(await testServer(s));
          }}
        >
          {test.kind === "testing" ? "Testing…" : "Test connection"}
        </Button>
        <Button type="button" variant="quiet" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
