/** Engine choices, stored in the settings table under "engines". Shared by the API and the browser. */

export interface EngineServer {
  id: string;
  /** What the player calls it: "Home PC", "Tailscale box". */
  name: string;
  /** ws:// or wss:// address of a Bastion engine bridge. */
  url: string;
  token: string;
  /** How deep to analyse with this engine. */
  depth: number;
  threads?: number;
  hashMb?: number;
}

/** A UCI engine on the computer running Bastion, started behind a bridge by the app itself. */
export interface LocalEngine {
  id: string;
  name: string;
  /** Full path to the engine program. */
  path: string;
  depth: number;
  threads?: number;
  hashMb?: number;
  /** Folder of Syzygy endgame tablebases, passed to the engine. */
  syzygy?: string;
}

export interface EngineSettings {
  /** "browser", or the id of a server or a local engine. */
  active: string;
  servers: EngineServer[];
  locals: LocalEngine[];
}

export const DEFAULT_ENGINE_SETTINGS: EngineSettings = { active: "browser", servers: [], locals: [] };

export const BROWSER_DEPTH = 18;
export const DEPTH_CHOICES = [18, 20, 22, 24, 26, 28, 30, 34] as const;

type Result<T> = { ok: true; value: T } | { ok: false; error: string };

export function validateServer(input: unknown): Result<EngineServer> {
  if (typeof input !== "object" || input === null) return { ok: false, error: "Missing server details." };
  const s = input as Record<string, unknown>;
  const name = typeof s.name === "string" ? s.name.trim() : "";
  const url = typeof s.url === "string" ? s.url.trim() : "";
  const token = typeof s.token === "string" ? s.token.trim() : "";
  const id = typeof s.id === "string" && /^[a-z0-9-]{4,40}$/.test(s.id) ? s.id : "";
  const depth = Number(s.depth);

  if (!id) return { ok: false, error: "Missing server id." };
  if (!name || name.length > 40) return { ok: false, error: "Give the server a name of up to 40 characters." };
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return { ok: false, error: "The address should look like ws://100.101.102.103:8765" };
  }
  if (parsed.protocol !== "ws:" && parsed.protocol !== "wss:") {
    return { ok: false, error: "The address must start with ws:// or wss://" };
  }
  if (url.length > 200) return { ok: false, error: "That address is too long." };
  if (token.length < 16 || token.length > 200) return { ok: false, error: "The access token should be at least 16 characters." };
  if (!Number.isInteger(depth) || depth < 10 || depth > 60) return { ok: false, error: "Depth should be between 10 and 60." };

  const threads = optInt(s.threads, 1, 512);
  const hashMb = optInt(s.hashMb, 1, 65536);
  if (threads === null) return { ok: false, error: "Threads should be a whole number from 1 to 512." };
  if (hashMb === null) return { ok: false, error: "Hash should be a whole number of megabytes." };

  return { ok: true, value: { id, name, url, token, depth, threads, hashMb } };
}

const optInt = (v: unknown, min: number, max: number) => {
  if (v === undefined || v === null || v === "") return undefined;
  const n = Number(v);
  return Number.isInteger(n) && n >= min && n <= max ? n : null;
};

export function validateLocal(input: unknown): Result<LocalEngine> {
  if (typeof input !== "object" || input === null) return { ok: false, error: "Missing engine details." };
  const s = input as Record<string, unknown>;
  const id = typeof s.id === "string" && /^[a-z0-9-]{4,40}$/.test(s.id) ? s.id : "";
  const name = typeof s.name === "string" ? s.name.trim() : "";
  const path = typeof s.path === "string" ? s.path.trim().replace(/^"(.*)"$/, "$1") : "";
  const syzygy = typeof s.syzygy === "string" && s.syzygy.trim() ? s.syzygy.trim().replace(/^"(.*)"$/, "$1") : undefined;
  const depth = Number(s.depth);
  if (!id) return { ok: false, error: "Missing engine id." };
  if (!name || name.length > 40) return { ok: false, error: "Give the engine a name of up to 40 characters." };
  if (!path || path.length > 400 || /[\x00-\x1f]/.test(path)) return { ok: false, error: "Give the full path to the engine program." };
  if (syzygy && (syzygy.length > 400 || /[\x00-\x1f]/.test(syzygy))) return { ok: false, error: "That tablebase folder isn't valid." };
  if (!Number.isInteger(depth) || depth < 10 || depth > 60) return { ok: false, error: "Depth should be between 10 and 60." };
  const threads = optInt(s.threads, 1, 512);
  const hashMb = optInt(s.hashMb, 1, 65536);
  if (threads === null) return { ok: false, error: "Threads should be a whole number from 1 to 512." };
  if (hashMb === null) return { ok: false, error: "Hash should be a whole number of megabytes." };
  return { ok: true, value: { id, name, path, depth, threads, hashMb, syzygy } };
}

export function validateEngineSettings(input: unknown): Result<EngineSettings> {
  if (typeof input !== "object" || input === null) return { ok: false, error: "Missing settings." };
  const s = input as Record<string, unknown>;
  if (!Array.isArray(s.servers) || s.servers.length > 10) return { ok: false, error: "Up to 10 servers." };
  const servers: EngineServer[] = [];
  for (const raw of s.servers) {
    const r = validateServer(raw);
    if (!r.ok) return r;
    servers.push(r.value);
  }
  const rawLocals = s.locals ?? [];
  if (!Array.isArray(rawLocals) || rawLocals.length > 10) return { ok: false, error: "Up to 10 local engines." };
  const locals: LocalEngine[] = [];
  for (const raw of rawLocals) {
    const r = validateLocal(raw);
    if (!r.ok) return r;
    locals.push(r.value);
  }
  const ids = [...servers, ...locals].map((x) => x.id);
  if (new Set(ids).size !== ids.length) return { ok: false, error: "Duplicate engine ids." };
  const active = typeof s.active === "string" ? s.active : "browser";
  if (active !== "browser" && !ids.includes(active)) return { ok: false, error: "Unknown active engine." };
  return { ok: true, value: { active, servers, locals } };
}
