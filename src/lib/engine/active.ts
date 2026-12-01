"use client";

import { engineDescription, getBrowserEngine } from "./browser";
import { BROWSER_DEPTH, DEFAULT_ENGINE_SETTINGS, type EngineServer, type EngineSettings, type LocalEngine } from "./config";
import { connectRemoteEngine } from "./remote";
import type { Engine } from "./types";

export interface ActiveEngine {
  engine: Engine;
  kind: "browser" | "remote" | "local";
  /** Which engine this is: "browser", or a server's or local engine's id. */
  id: string;
  /** "Home PC, Stockfish 17.1" or "the built-in Stockfish 19 (lite)". */
  label: string;
  depth: number;
  /** How long one position may take, in ms. */
  movetime: number;
  /** Set when the chosen engine couldn't be used and we fell back. */
  notice?: string;
}

/** An engine you can choose: the built-in one, a server, or a program on this computer. */
export interface EngineChoice {
  id: string;
  name: string;
  kind: ActiveEngine["kind"];
}

let settingsPromise: Promise<EngineSettings> | null = null;
const connections = new Map<string, Promise<Engine>>();

export function loadEngineSettings(): Promise<EngineSettings> {
  settingsPromise ??= fetch("/api/settings/engines")
    .then((r) => (r.ok ? (r.json() as Promise<EngineSettings>) : DEFAULT_ENGINE_SETTINGS))
    .then((s) => ({ ...s, locals: s.locals ?? [] }))
    .catch(() => DEFAULT_ENGINE_SETTINGS);
  return settingsPromise;
}

/** Call after settings change so the next analysis picks them up. */
export function invalidateEngineSettings() {
  settingsPromise = null;
  for (const [, p] of connections) p.then((e) => e.destroy()).catch(() => {});
  connections.clear();
}

export async function listEngines(): Promise<EngineChoice[]> {
  const s = await loadEngineSettings();
  return [
    { id: "browser", name: `Built-in ${engineDescription()}`, kind: "browser" },
    ...s.locals.map((l) => ({ id: l.id, name: l.name, kind: "local" as const })),
    ...s.servers.map((x) => ({ id: x.id, name: x.name, kind: "remote" as const })),
  ];
}

async function reuse(key: string, open: () => Promise<Engine>): Promise<Engine> {
  let pending = connections.get(key);
  if (pending) {
    const engine = await pending.catch(() => null);
    if (engine?.alive) return engine;
    connections.delete(key);
  }
  pending = open();
  connections.set(key, pending);
  pending.catch(() => connections.delete(key));
  return pending;
}

function connectServer(server: EngineServer): Promise<Engine> {
  return reuse(["server", server.id, server.url, server.token, server.threads ?? "", server.hashMb ?? ""].join("|"), () => connectRemoteEngine(server));
}

const localHosts = new Map<string, string>();

/** Asks the app to start a program on the Bastion host behind a bridge, then connects to it. */
function connectLocal(local: LocalEngine): Promise<Engine> {
  return reuse(["local", local.id, local.path, local.syzygy ?? "", local.threads ?? "", local.hashMb ?? ""].join("|"), async () => {
    const res = await fetch("/api/engines/local", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "start", id: local.id }) });
    const data = (await res.json().catch(() => ({}))) as { url?: string; token?: string; host?: string; error?: string };
    if (!res.ok || !data.url || !data.token) throw new Error(`${local.name} couldn't be started: ${data.error ?? "unknown problem"}.`);
    if (data.host) localHosts.set(local.id, data.host);
    return connectRemoteEngine({ name: local.name, url: data.url, token: data.token, threads: local.threads, hashMb: local.hashMb });
  });
}

export function builtIn(notice?: string): ActiveEngine {
  return {
    engine: getBrowserEngine(),
    kind: "browser",
    id: "browser",
    label: `the built-in ${engineDescription()}`,
    depth: BROWSER_DEPTH,
    movetime: 12_000,
    notice,
  };
}

/** A particular engine by id. Throws when it can't be reached (no fallback). */
export async function getEngine(id: string): Promise<ActiveEngine> {
  if (id === "browser") return builtIn();
  const settings = await loadEngineSettings();
  const local = settings.locals.find((l) => l.id === id);
  if (local) {
    const engine = await connectLocal(local);
    const host = localHosts.get(local.id);
    return {
      engine,
      kind: "local",
      id,
      label: `${local.name}${engine.name && engine.name !== local.name ? ` (${engine.name})` : ""}${host ? ` · ${host}` : " · Bastion host"}`,
      depth: local.depth,
      movetime: 60_000,
    };
  }
  const server = settings.servers.find((s) => s.id === id);
  if (!server) throw new Error("That engine isn't in your settings any more.");
  const engine = await connectServer(server);
  return { engine, kind: "remote", id, label: `${server.name}${engine.name ? `, ${engine.name}` : ""}`, depth: server.depth, movetime: 60_000 };
}

/** Stops any already-connected remote/local engines without starting new ones. */
export function stopConnectedEngines() {
  for (const [, p] of connections) {
    void p.then((e) => e.alive && e.stop()).catch(() => {});
  }
}

/** The engine the player chose in Settings, or the built-in one if it can't be reached. */
export async function getActiveEngine(): Promise<ActiveEngine> {
  const settings = await loadEngineSettings();
  if (settings.active === "browser") return builtIn();
  try {
    return await getEngine(settings.active);
  } catch (e) {
    const raw = (e as Error).message?.trim() || "";
    const reason =
      !raw || /^failed to fetch$/i.test(raw) || /networkerror/i.test(raw)
        ? "Local engine unreachable."
        : /[.!?]$/.test(raw)
          ? raw
          : `${raw}.`;
    return builtIn(`${reason} Using the built-in engine for now.`);
  }
}
