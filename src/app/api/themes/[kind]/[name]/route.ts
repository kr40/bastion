import { existsSync, readdirSync, statSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { type NextRequest, NextResponse } from "next/server";

/**
 * Your own pieces and sounds (PLAN-6, Part B2): files you put in the folder `data/themes` on this
 * computer are used by the app when "Your own" is chosen in Settings. What goes there is yours to
 * choose and never part of the app.
 *
 *   data/themes/pieces/  wK wQ wR wB wN wP bK bQ bR bB bN bP   as .svg, .png or .webp
 *   data/themes/sounds/  move capture check                    as .mp3, .ogg or .wav
 *
 * GET /api/themes/piece/wK    that picture        GET /api/themes/sound/move    that sound
 * GET /api/themes/list/all    which files are there
 * GET /api/themes/css/pieces  the style rules for the pieces found (a piece with no file keeps the classic picture)
 */
const DIR = path.join(process.cwd(), "data", "themes");
const PIECES = ["wK", "wQ", "wR", "wB", "wN", "wP", "bK", "bQ", "bR", "bB", "bN", "bP"];
const SOUNDS = ["move", "capture", "check"];
const TYPES: Record<string, string> = { ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav" };
const KINDS = { piece: { dir: "pieces", names: PIECES, ext: [".svg", ".png", ".webp"] }, sound: { dir: "sounds", names: SOUNDS, ext: [".mp3", ".ogg", ".wav"] } } as const;

/** The file for a name, whatever its case and whichever allowed extension it has. */
function find(kind: keyof typeof KINDS, name: string): string | null {
  const k = KINDS[kind];
  const dir = path.join(DIR, k.dir);
  if (!existsSync(dir)) return null;
  const files = readdirSync(dir);
  for (const ext of k.ext) {
    const hit = files.find((f) => f.toLowerCase() === `${name}${ext}`.toLowerCase());
    if (hit) return path.join(dir, hit);
  }
  return null;
}

export async function GET(_request: NextRequest, { params }: { params: Promise<{ kind: string; name: string }> }) {
  const { kind, name } = await params;
  if (kind === "list") {
    return NextResponse.json({
      folder: DIR,
      pieces: PIECES.filter((n) => find("piece", n)),
      sounds: SOUNDS.filter((n) => find("sound", n)),
    });
  }
  if (kind === "css") {
    const ROLE: Record<string, string> = { K: "king", Q: "queen", R: "rook", B: "bishop", N: "knight", P: "pawn" };
    const rules = PIECES.flatMap((n) => {
      const file = find("piece", n);
      if (!file) return [];
      const colour = n[0] === "w" ? "white" : "black";
      // The file's time of change is in the address, so a replaced picture is fetched afresh.
      const url = `/api/themes/piece/${n}?v=${Math.round(statSync(file).mtimeMs)}`;
      return [`html[data-pieces="custom"] .cg-wrap piece.${ROLE[n[1]]}.${colour}, html[data-pieces="custom"] .fig-${ROLE[n[1]]}-${colour} { background-image: url("${url}"); }`];
    });
    return new NextResponse(`${rules.join("\n")}\n`, { headers: { "content-type": "text/css; charset=utf-8", "cache-control": "no-cache" } });
  }
  if (kind !== "piece" && kind !== "sound") return NextResponse.json({ error: "Not found" }, { status: 404 });
  // Only the names above are ever looked for, so nothing outside the folder can be asked for.
  if (!(KINDS[kind].names as readonly string[]).includes(name)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const file = find(kind, name);
  if (!file) return NextResponse.json({ error: "No such file in data/themes" }, { status: 404 });
  const body = await readFile(file);
  return new NextResponse(new Uint8Array(body), {
    headers: {
      "content-type": TYPES[path.extname(file).toLowerCase()] ?? "application/octet-stream",
      // Checked again each time, so a file you replace is seen without restarting the app.
      "cache-control": "no-cache",
      // A picture file is shown as a picture and nothing else.
      "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'",
      "x-content-type-options": "nosniff",
    },
  });
}
