import "server-only";
import path from "node:path";
import { engine } from "./engine";
import { dataPath } from "./paths";
import { getSetting, setSetting } from "./settings";

/**
 * Endgame tablebases on this computer (PLAN-4 phase 39): Syzygy files in
 * Settings' chosen folder (default data/syzygy), read by the app's own engine.
 * When local files don't cover a position, an optional remote tablebase server
 * (e.g. a desktop PC with 6-piece tables) is asked before falling back to
 * Lichess's online tablebase.
 */

export const syzygyDir = () => path.resolve(/*turbopackIgnore: true*/ process.env.BASTION_SYZYGY_DIR ?? process.env.OUTPOST_SYZYGY_DIR ?? dataPath("syzygy"));

export interface TablebaseSettings {
  /** Custom local Syzygy folder (blank = default `syzygyDir()`). */
  dir: string;
  /** Optional remote tablebase URL (e.g. `http://100.x.y.z:3000/api/tablebase`). */
  remoteUrl: string;
}

export interface TablebaseAnswer {
  category: string;
  dtz: number | null;
  dtm: number | null;
  moves: { uci: string; san: string; category: string; dtz: number | null; dtm: number | null; zeroing: boolean }[];
  source: "local" | "remote" | "online";
}

export interface TablebaseStatus {
  files: number;
  /** The most pieces the tables on disk cover; 0 when there are none. */
  maxPieces: number;
  dir: string;
  defaultDir: string;
  isCustomDir: boolean;
  remoteUrl: string;
}

function normalizeUrl(raw: string): string | null {
  const trimmed = raw.trim().replace(/\/+$/, "");
  if (!trimmed) return "";
  try {
    const u = new URL(trimmed);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    return u.toString().replace(/\/+$/, "");
  } catch {
    return null;
  }
}

export async function getTablebaseSettings(): Promise<TablebaseSettings> {
  const raw = (await getSetting<Partial<TablebaseSettings>>("tablebase")) ?? {};
  const dir = typeof raw.dir === "string" ? raw.dir.trim() : "";
  const remoteUrl = typeof raw.remoteUrl === "string" ? (normalizeUrl(raw.remoteUrl) ?? "") : "";
  return { dir, remoteUrl };
}

let known: { at: number; dir: string; files: number; maxPieces: number } | null = null;

export async function setTablebaseSettings(next: Partial<TablebaseSettings>): Promise<TablebaseStatus> {
  const cur = await getTablebaseSettings();
  let dir = cur.dir;
  let remoteUrl = cur.remoteUrl;
  if (typeof next.dir === "string") {
    const cleaned = next.dir.trim().replace(/^"(.*)"$/, "$1");
    if (cleaned && !path.isAbsolute(cleaned)) {
      throw new Error("Give the full folder path, starting from / or a drive letter.");
    }
    dir = cleaned;
  }
  if (typeof next.remoteUrl === "string") {
    const norm = normalizeUrl(next.remoteUrl);
    if (norm === null) throw new Error("Give an http:// or https:// address, or leave it blank.");
    remoteUrl = norm;
  }
  await setSetting("tablebase", { dir, remoteUrl });
  known = null;
  return tablebaseStatus();
}

/** What is on disk. Asked again after a minute, so a download shows up without a restart. */
export async function tablebaseStatus(): Promise<TablebaseStatus> {
  const s = await getTablebaseSettings();
  const defaultDir = syzygyDir();
  const activeDir = s.dir || defaultDir;
  if (known && known.dir === activeDir && Date.now() - known.at < 60_000) {
    return { files: known.files, maxPieces: known.maxPieces, dir: activeDir, defaultDir, isCustomDir: Boolean(s.dir), remoteUrl: s.remoteUrl };
  }
  const probe = await engine<{ files: number; maxPieces: number }>("tablebaseStatus", { dir: activeDir }, 10_000).catch(() => ({ files: 0, maxPieces: 0 }));
  known = { at: Date.now(), dir: activeDir, files: probe.files, maxPieces: probe.maxPieces };
  return { files: probe.files, maxPieces: probe.maxPieces, dir: activeDir, defaultDir, isCustomDir: Boolean(s.dir), remoteUrl: s.remoteUrl };
}

/** The verdict from the tables on disk, or null when they don't cover the position (too many pieces, castling rights, no files). */
export async function localTablebase(fen: string): Promise<TablebaseAnswer | null> {
  const pieces = fen.split(" ")[0].replace(/[^a-zA-Z]/g, "").length;
  const status = await tablebaseStatus();
  if (pieces > status.maxPieces) return null;
  const r = await engine<TablebaseAnswer>("tablebase", { dir: status.dir, fen }, 15_000).catch(() => null);
  return r ? { ...r, moves: r.moves.slice(0, 40), source: "local" } : null;
}

/** Optional remote tablebase server (for example a desktop PC holding 6-piece tables over Tailscale). */
export async function remoteTablebase(fen: string): Promise<TablebaseAnswer | null> {
  const { remoteUrl } = await getTablebaseSettings();
  if (!remoteUrl) return null;
  const sep = remoteUrl.includes("?") ? "&" : "?";
  try {
    const res = await fetch(`${remoteUrl}${sep}fen=${encodeURIComponent(fen)}`, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(4000),
      cache: "no-store",
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      category?: string;
      dtz?: number | null;
      dtm?: number | null;
      moves?: { uci: string; san: string; category: string; dtz: number | null; dtm: number | null; zeroing: boolean }[];
    };
    if (!data?.category || !Array.isArray(data.moves)) return null;
    return {
      category: data.category,
      dtz: data.dtz ?? null,
      dtm: data.dtm ?? null,
      moves: data.moves.slice(0, 40).map((m) => ({ uci: m.uci, san: m.san, category: m.category, dtz: m.dtz ?? null, dtm: m.dtm ?? null, zeroing: Boolean(m.zeroing) })),
      source: "remote",
    };
  } catch {
    return null;
  }
}
