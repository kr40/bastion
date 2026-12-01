import { spawn } from "node:child_process";
import path from "node:path";
import { sql } from "drizzle-orm";
import { connection, type NextRequest, NextResponse } from "next/server";
import { db } from "@/db/client";
import { games } from "@/db/schema";
import { DEFAULT_ENGINE_SETTINGS, validateEngineSettings } from "@/lib/engine/config";
import { addBook, getBookSettings } from "@/server/books";
import { getAccounts } from "@/server/games";
import { findEngines, probeEngine } from "@/server/local-engines";
import { getMaiaSettings, maiaAvailable } from "@/server/maia";
import { listDatabases } from "@/server/refdb";
import { fromAnotherSite } from "@/server/same-origin";
import { getSetting, setSetting } from "@/server/settings";
import { tablebaseStatus } from "@/server/tablebase";

interface TbDownloadState {
  state: "idle" | "running" | "done" | "error";
  size?: "small" | "full";
  note?: string;
}

const g = globalThis as unknown as { __outpostTbDownload?: TbDownloadState };

function tbDownloadState(): TbDownloadState {
  return g.__outpostTbDownload ?? { state: "idle" };
}

/**
 * GET /api/setup — Live read-only snapshot of every optional component and tool
 * on this computer (keys are checked for presence only, never returned).
 */
export async function GET() {
  await connection();
  const [accounts, gamesRow, puzzleRow, rawEngines, tb, refDbs, books, maia, maiaOk, geminiKey, anthropicKey, lichessToken, youtubeKey, twitch] =
    await Promise.all([
      getAccounts(),
      db.select({ n: sql<number>`count(*)` }).from(games).then((r) => Number(r[0]?.n ?? 0)).catch(() => 0),
      db
        .run(sql`SELECT COALESCE((SELECT rowid FROM puzzles ORDER BY rowid DESC LIMIT 1), 0) AS n`)
        .then((r) => Number((r.rows[0] as unknown as { n?: number } | undefined)?.n ?? 0))
        .catch(() => 0),
      getSetting("engines"),
      tablebaseStatus().catch(() => ({ files: 0, maxPieces: 0, dir: "", defaultDir: "", isCustomDir: false, remoteUrl: "" })),
      listDatabases().catch(() => ({ databases: [], engine: { available: false } })),
      getBookSettings().catch(() => ({ books: [], practice: null })),
      getMaiaSettings().catch(() => null),
      maiaAvailable().catch(() => false),
      getSetting("geminiKey"),
      getSetting("anthropicKey"),
      getSetting("lichessToken"),
      getSetting("youtubeKey"),
      getSetting("twitch"),
    ]);

  const parsedEngines = rawEngines ? validateEngineSettings(rawEngines) : null;
  const eng = parsedEngines?.ok ? parsedEngines.value : DEFAULT_ENGINE_SETTINGS;
  const activeLocal = eng.locals.find((l) => l.id === eng.active);
  const activeServer = eng.servers.find((s) => s.id === eng.active);
  const activeName = activeLocal?.name ?? activeServer?.name ?? "Built-in Stockfish (browser)";

  // Only surface external native engines (skip the bundled JS stockfish fallback) when suggesting paths to add.
  const existingPaths = new Set(eng.locals.map((l) => l.path));
  const detectedPaths = findEngines().filter((p) => !/\.[cm]?js$/i.test(p) && !existingPaths.has(p));

  const readyDbs = refDbs.databases.filter((d) => d.status === "ready");
  const totalRefGames = readyDbs.reduce((sum, d) => sum + d.games, 0);

  return NextResponse.json({
    accounts,
    gamesCount: gamesRow,
    engines: {
      active: eng.active,
      activeName,
      localsCount: eng.locals.length,
      serversCount: eng.servers.length,
      detectedPaths,
    },
    puzzles: { count: puzzleRow },
    tablebases: {
      files: tb.files,
      maxPieces: tb.maxPieces,
      dir: tb.dir,
      remoteUrl: tb.remoteUrl,
      download: tbDownloadState(),
    },
    databases: {
      count: readyDbs.length,
      totalGames: totalRefGames,
      engineAvailable: refDbs.engine.available,
    },
    books: {
      count: books.books.length,
      names: books.books.map((b) => b.name),
    },
    maia: {
      enabled: Boolean(maia?.enabled),
      available: maiaOk,
      hasRemote: Boolean(maia?.remoteUrl),
      model: maia?.model ?? "maia3-23m",
    },
    apis: {
      coach: Boolean(geminiKey || anthropicKey),
      lichess: Boolean(lichessToken),
      youtube: Boolean(youtubeKey),
      twitch: Boolean(twitch),
    },
  });
}

/**
 * POST /api/setup — Safe, user-triggered setup actions from onboarding or Settings.
 *  - { action: "addDetectedEngine", path }
 *  - { action: "downloadTablebases", size: "small" | "full" }
 *  - { action: "addBook", path, name? }
 */
export async function POST(request: NextRequest) {
  if (fromAnotherSite(request)) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!b) return NextResponse.json({ error: "Bad request" }, { status: 400 });

  if (b.action === "addDetectedEngine" && typeof b.path === "string") {
    const clean = b.path.trim().replace(/^"(.*)"$/, "$1");
    try {
      const info = await probeEngine(clean);
      const raw = await getSetting("engines");
      const parsed = raw ? validateEngineSettings(raw) : null;
      const cur = parsed?.ok ? parsed.value : DEFAULT_ENGINE_SETTINGS;
      const existing = cur.locals.find((l) => l.path === clean);
      if (existing) {
        await setSetting("engines", { ...cur, active: existing.id });
        return NextResponse.json({ ok: true, name: existing.name });
      }
      const id = `loc-${Date.now().toString(36)}`;
      const name = (info.name ?? path.basename(clean)).slice(0, 40);
      const next = { ...cur, active: id, locals: [...cur.locals, { id, name, path: clean, depth: 22 }] };
      const valid = validateEngineSettings(next);
      if (!valid.ok) return NextResponse.json({ error: valid.error }, { status: 400 });
      await setSetting("engines", valid.value);
      return NextResponse.json({ ok: true, name });
    } catch (e) {
      return NextResponse.json({ error: (e as Error).message }, { status: 400 });
    }
  }

  if (b.action === "downloadTablebases") {
    const size = b.size === "full" ? "full" : "small";
    if (g.__outpostTbDownload?.state === "running") {
      return NextResponse.json({ ok: true, download: g.__outpostTbDownload });
    }
    const script = path.join(/*turbopackIgnore: true*/ process.cwd(), "scripts", "download-tablebases.mjs");
    const args = size === "small" ? [script, "--small"] : [script];
    g.__outpostTbDownload = {
      state: "running",
      size,
      note: size === "small" ? "Downloading 3- and 4-piece tables (~4 MB)…" : "Downloading 3-, 4-, and 5-piece tables (~940 MB)…",
    };
    const child = spawn(process.execPath, args, { windowsHide: true });
    let lastLine = "";
    child.stdout.on("data", (d: Buffer) => {
      const lines = d.toString("utf8").trim().split(/\r?\n/).filter(Boolean);
      if (lines.length) {
        lastLine = lines.at(-1)!;
        if (g.__outpostTbDownload?.state === "running") g.__outpostTbDownload = { ...g.__outpostTbDownload, note: lastLine };
      }
    });
    child.stderr.on("data", (d: Buffer) => {
      const text = d.toString("utf8").trim();
      if (text) lastLine = text.split(/\r?\n/).at(-1) ?? lastLine;
    });
    child.on("error", (e) => {
      g.__outpostTbDownload = { state: "error", size, note: e.message };
    });
    child.on("close", (code) => {
      g.__outpostTbDownload =
        code === 0
          ? { state: "done", size, note: "Download complete." }
          : { state: "error", size, note: lastLine || "Download stopped early. You can try again — already downloaded files are kept." };
    });
    return NextResponse.json({ ok: true, download: g.__outpostTbDownload });
  }

  if (b.action === "addBook" && typeof b.path === "string") {
    try {
      const book = await addBook(typeof b.name === "string" ? b.name : "", b.path);
      return NextResponse.json({ ok: true, book });
    } catch (e) {
      return NextResponse.json({ error: (e as Error).message }, { status: 400 });
    }
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
