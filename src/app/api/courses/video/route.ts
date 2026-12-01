import { createReadStream, existsSync, statSync } from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { type NextRequest, NextResponse } from "next/server";
import { connection } from "next/server";
import { lessonVideo } from "@/server/courses";

const TYPES: Record<string, string> = { ".mp4": "video/mp4", ".m4v": "video/mp4", ".webm": "video/webm", ".mkv": "video/x-matroska", ".mov": "video/quicktime" };

/**
 * GET ?id=<course>&lesson=<id> plays one episode of a video course you own
 * (PLAN-4 phase 35). The file is read from its folder on this computer and
 * sent in the ranges the player asks for, so it can be scrubbed; nothing is
 * copied into the app.
 */
export async function GET(request: NextRequest) {
  await connection();
  const id = request.nextUrl.searchParams.get("id") ?? "";
  const lesson = request.nextUrl.searchParams.get("lesson") ?? "";
  const file = await lessonVideo(id, lesson);
  if (!file) return NextResponse.json({ error: "That lesson isn't in the course." }, { status: 404 });
  if (!existsSync(file)) return NextResponse.json({ error: "The video file isn't where the course says it is." }, { status: 404 });
  const size = statSync(file).size;
  const type = TYPES[path.extname(file).toLowerCase()] ?? "application/octet-stream";
  const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("range") ?? "");
  if (!range) {
    return new Response(Readable.toWeb(createReadStream(file)) as ReadableStream, {
      headers: { "content-type": type, "content-length": String(size), "accept-ranges": "bytes", "cache-control": "no-store" },
    });
  }
  // "bytes=100-" from 100 to the end; "bytes=-500" the last 500.
  let start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2] || 0));
  let end = range[1] && range[2] ? Number(range[2]) : size - 1;
  if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= size) {
    return new Response(null, { status: 416, headers: { "content-range": `bytes */${size}` } });
  }
  start = Math.max(0, start);
  // A few megabytes at a time keeps seeking quick.
  end = Math.min(end, size - 1, start + 4 * 1024 * 1024 - 1);
  return new Response(Readable.toWeb(createReadStream(file, { start, end })) as ReadableStream, {
    status: 206,
    headers: { "content-type": type, "content-length": String(end - start + 1), "content-range": `bytes ${start}-${end}/${size}`, "accept-ranges": "bytes", "cache-control": "no-store" },
  });
}
