import "server-only";
import { type ChildProcessWithoutNullStreams, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { createInterface } from "node:readline";
import { getSetting, setSetting } from "./settings";

/**
 * Maia-3 (PLAN-3 phase 29): a model that predicts the move a person of a
 * given rating would play. Runs either:
 *  - against an optional remote Maia HTTP server (e.g. a desktop GPU over Tailscale),
 *  - or locally via scripts/maia-server.py in its own Python environment,
 * with automatic fallback to local CPU Maia when a remote server is offline.
 */

export const MAIA_MODELS = ["maia3-5m", "maia3-23m", "maia3-79m"] as const;
export type MaiaModel = (typeof MAIA_MODELS)[number];

export interface MaiaSettings {
  enabled: boolean;
  /** The Python in the local Maia-3 environment. */
  python: string;
  model: MaiaModel;
  /** Optional remote Maia HTTP server base URL (e.g. http://100.x.y.z:8766 or https://alien.ts.net:8766). */
  remoteUrl: string;
  /** Optional Bearer token matching MAIA_SERVER_TOKEN on the remote server. Never returned to the client. */
  remoteToken: string;
}

export type PublicMaiaSettings = Omit<MaiaSettings, "remoteToken"> & {
  hasRemoteToken: boolean;
  localAvailable: boolean;
};

// Default Maia-3 virtualenv Python path per OS (override via BASTION_MAIA_PYTHON).
const DEFAULT_PYTHON =
  process.env.BASTION_MAIA_PYTHON ??
  process.env.OUTPOST_MAIA_PYTHON ??
  (process.platform === "win32"
    ? ["C:", "Chess", "maia3", ".venv", "Scripts", "python.exe"].join("\\")
    : path.join(os.homedir(), "maia3", ".venv", "bin", "python"));

export function normalizeRemoteUrl(raw: string): string | null {
  const trimmed = raw.trim().replace(/\/+$/, "");
  if (!trimmed) return "";
  try {
    const u = new URL(trimmed);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    return `${u.origin}${u.pathname === "/" ? "" : u.pathname.replace(/\/+$/, "")}`;
  } catch {
    return null;
  }
}

export async function getMaiaSettings(): Promise<MaiaSettings> {
  const v = (await getSetting<Partial<MaiaSettings>>("maia")) ?? {};
  const remoteUrl = typeof v.remoteUrl === "string" ? (normalizeRemoteUrl(v.remoteUrl) ?? "") : "";
  return {
    enabled: v.enabled ?? (Boolean(remoteUrl) || existsSync(DEFAULT_PYTHON)),
    python: typeof v.python === "string" && v.python ? v.python : DEFAULT_PYTHON,
    model: MAIA_MODELS.includes(v.model as MaiaModel) ? (v.model as MaiaModel) : "maia3-23m",
    remoteUrl,
    remoteToken: typeof v.remoteToken === "string" ? v.remoteToken : "",
  };
}

export function publicMaiaSettings(s: MaiaSettings): PublicMaiaSettings {
  const { remoteToken, ...rest } = s;
  return { ...rest, hasRemoteToken: Boolean(remoteToken), localAvailable: existsSync(s.python) };
}

export async function setMaiaSettings(next: Partial<MaiaSettings>) {
  const value = { ...(await getMaiaSettings()), ...next };
  await setSetting("maia", value);
  stopMaia();
  return value;
}

export interface MaiaMove {
  uci: string;
  /** Share of players at that rating who play it here, 0-1. */
  p: number;
  /** Maia's expected outcome for the mover in human games, per mille. */
  wdl: [number, number, number];
}

interface Proc {
  child: ChildProcessWithoutNullStreams;
  key: string;
  ready: Promise<void>;
  pending: Map<number, (r: { moves?: MaiaMove[]; pick?: string | null; error?: string }) => void>;
  nextId: number;
}

const g = globalThis as unknown as { __outpostMaia?: Proc | null };

export function stopMaia() {
  g.__outpostMaia?.child.kill();
  g.__outpostMaia = null;
}

function start(s: MaiaSettings): Proc {
  const key = `${s.python}|${s.model}`;
  if (g.__outpostMaia && g.__outpostMaia.key === key && g.__outpostMaia.child.exitCode === null) return g.__outpostMaia;
  stopMaia();
  const script = process.env.BASTION_MAIA_SCRIPT ?? process.env.OUTPOST_MAIA_SCRIPT ?? path.join(/*turbopackIgnore: true*/ process.cwd(), "scripts", "maia-server.py");
  // Offline: the models were downloaded once; nothing is fetched while you play.
  const child = spawn(s.python, [script, "--model", s.model], { env: { ...process.env, HF_HUB_OFFLINE: "1", PYTHONUNBUFFERED: "1" }, windowsHide: true });
  child.stdin.on("error", () => {});
  const pending: Proc["pending"] = new Map();
  let markReady: () => void = () => {};
  let fail: (e: Error) => void = () => {};
  const ready = new Promise<void>((res, rej) => {
    markReady = res;
    fail = rej;
  });
  ready.catch(() => {});
  const lines = createInterface({ input: child.stdout });
  lines.on("line", (line) => {
    try {
      const msg = JSON.parse(line) as { ready?: boolean; id?: number; moves?: MaiaMove[]; pick?: string | null; error?: string };
      if (msg.ready) return markReady();
      if (typeof msg.id === "number") {
        pending.get(msg.id)?.(msg);
        pending.delete(msg.id);
      }
    } catch {
      // Not ours: ignore stray output.
    }
  });
  child.stderr.resume();
  const cleanup = (err: Error) => {
    lines.close();
    fail(err);
    for (const r of pending.values()) r({ error: err.message });
    pending.clear();
    if (g.__outpostMaia?.child === child) g.__outpostMaia = null;
  };
  child.on("exit", () => cleanup(new Error("Maia stopped.")));
  child.on("error", (e) => cleanup(e));
  const proc: Proc = { child, key, ready, pending, nextId: 1 };
  g.__outpostMaia = proc;
  return proc;
}

/** Whether Maia is set up here: switched on, and either a remote server URL or local Python is configured. */
export async function maiaAvailable(): Promise<boolean> {
  const s = await getMaiaSettings();
  return s.enabled && (Boolean(s.remoteUrl) || existsSync(s.python));
}

async function predictRemote(
  s: MaiaSettings,
  q: { fen: string; moves?: string[]; elo: number; oppElo?: number; top?: number },
): Promise<{ moves: MaiaMove[]; pick: string | null; source: "remote"; device?: string }> {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (s.remoteToken) headers.authorization = `Bearer ${s.remoteToken}`;
  const res = await fetch(`${s.remoteUrl}/predict`, {
    method: "POST",
    headers,
    body: JSON.stringify({ fen: q.fen, moves: q.moves ?? [], elo: q.elo, oppElo: q.oppElo ?? q.elo, top: q.top ?? 8 }),
    signal: AbortSignal.timeout(5000),
    cache: "no-store",
  });
  if (res.status === 401) throw new Error("The remote Maia server refused the access token.");
  const data = (await res.json().catch(() => null)) as { moves?: MaiaMove[]; error?: string; device?: string } | null;
  if (!res.ok || !data?.moves) throw new Error(data?.error ?? "The remote Maia server didn't answer.");
  return { moves: data.moves, pick: pickHuman(data.moves), source: "remote", device: data.device };
}

/**
 * What players at a rating play from a position: the game so far from `fen`
 * (so Maia sees the recent moves), the rating of the side to move and of its
 * opponent. Returns the likeliest moves and one picked the way a person might.
 * If a remote Maia server is configured, it is tried first and falls back to
 * local CPU Maia when offline.
 */
export async function maiaPredict(
  q: { fen: string; moves?: string[]; elo: number; oppElo?: number; top?: number },
): Promise<{ moves: MaiaMove[]; pick: string | null; source: "remote" | "local"; device?: string }> {
  const s = await getMaiaSettings();
  if (!s.enabled) throw new Error("Maia is switched off in Settings.");

  let remoteError: string | null = null;
  if (s.remoteUrl) {
    try {
      return await predictRemote(s, q);
    } catch (e) {
      remoteError = (e as Error).message;
      // Auth errors should surface immediately instead of silently masking a bad token.
      if (remoteError.includes("refused the access token") || !existsSync(s.python)) {
        throw new Error(remoteError.includes("refused") ? remoteError : `Couldn't reach the remote Maia server (${s.remoteUrl}).`);
      }
    }
  }

  if (!existsSync(s.python)) {
    throw new Error(remoteError ?? "Maia isn't installed at the path configured in Settings.");
  }
  const p = start(s);
  let startTimer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      p.ready,
      new Promise<never>((_, rej) => {
        startTimer = setTimeout(() => {
          stopMaia();
          rej(new Error("Maia took too long to start."));
        }, 60_000);
      }),
    ]);
  } finally {
    if (startTimer) clearTimeout(startTimer);
  }
  const id = p.nextId++;
  const r = await new Promise<{ moves?: MaiaMove[]; pick?: string | null; error?: string }>((resolve) => {
    if (p.child.exitCode !== null || !p.child.stdin.writable || p.child.stdin.destroyed) {
      resolve({ error: "Maia stopped." });
      return;
    }
    const timer = setTimeout(() => {
      p.pending.delete(id);
      resolve({ error: "Maia didn't answer." });
    }, 20_000);
    p.pending.set(id, (x) => {
      clearTimeout(timer);
      resolve(x);
    });
    try {
      p.child.stdin.write(`${JSON.stringify({ id, fen: q.fen, moves: q.moves ?? [], elo: q.elo, oppElo: q.oppElo ?? q.elo, top: q.top ?? 8 })}\n`);
    } catch {
      clearTimeout(timer);
      p.pending.delete(id);
      resolve({ error: "Maia stopped." });
    }
  });
  if (r.error || !r.moves) throw new Error(r.error ?? "Maia didn't answer.");
  return { moves: r.moves, pick: pickHuman(r.moves), source: "local" };
}

/** A move chosen the way a person at that rating might: by Maia's probabilities, among the likeliest few. */
export function pickHuman(moves: MaiaMove[], rand = Math.random()): string | null {
  const total = moves.reduce((n, m) => n + m.p, 0);
  if (!moves.length || total <= 0) return moves[0]?.uci ?? null;
  let x = rand * total;
  for (const m of moves) {
    x -= m.p;
    if (x <= 0) return m.uci;
  }
  return moves.at(-1)!.uci;
}
