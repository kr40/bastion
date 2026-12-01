import { createReadStream, existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { connection, type NextRequest, NextResponse } from "next/server";
import { getVideoPosition, lessonCaptions, lessonVideo, setVideoPosition } from "@/server/courses";
import { fromAnotherSite } from "@/server/same-origin";

const TYPES: Record<string, string> = { ".mp4": "video/mp4", ".m4v": "video/mp4", ".webm": "video/webm", ".mkv": "video/x-matroska", ".mov": "video/quicktime" };

function srtToVtt(srt: string): string {
  const body = srt
    .replace(/^\uFEFF/, "")
    .replace(/\r\n/g, "\n")
    .replace(/(\d{2}:\d{2}:\d{2}),(\d{3})\s*-->\s*(\d{2}:\d{2}:\d{2}),(\d{3})/g, "$1.$2 --> $3.$4");
  return `WEBVTT\n\n${body}`;
}

/**
 * GET ?id=<course>&lesson=<id>              streams one episode with Range support for smooth seeking
 * GET ?id=<course>&lesson=<id>&captions=1   returns WebVTT subtitles if a sidecar .vtt/.srt exists (404 otherwise)
 * GET ?id=<course>&lesson=<id>&progress=1   returns last saved playback time in seconds
 */
export async function GET(request: NextRequest) {
  await connection();
  const id = request.nextUrl.searchParams.get("id") ?? "";
  const lesson = request.nextUrl.searchParams.get("lesson") ?? "";

  if (request.nextUrl.searchParams.get("progress") === "1") {
    if (!id || !lesson) return NextResponse.json({ time: 0, updatedAt: 0 });
    const saved = await getVideoPosition(id, lesson);
    return NextResponse.json(saved ?? { time: 0, updatedAt: 0 });
  }

  if (request.nextUrl.searchParams.get("captions") === "1") {
    const cap = await lessonCaptions(id, lesson);
    if (!cap) return new Response(null, { status: 404 });
    const raw = readFileSync(cap.file, "utf8");
    const vtt = cap.format === "srt" ? srtToVtt(raw) : raw;
    return new Response(vtt, {
      headers: { "content-type": "text/vtt; charset=utf-8", "cache-control": "private, max-age=600" },
    });
  }

  const file = await lessonVideo(id, lesson);
  if (!file) return NextResponse.json({ error: "That lesson isn't in the course." }, { status: 404 });
  if (!existsSync(file)) return NextResponse.json({ error: "The video file isn't where the course says it is." }, { status: 404 });
  const size = statSync(file).size;
  const type = TYPES[path.extname(file).toLowerCase()] ?? "application/octet-stream";
  const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("range") ?? "");
  if (!range) {
    return new Response(Readable.toWeb(createReadStream(file)) as ReadableStream, {
      headers: { "content-type": type, "content-length": String(size), "accept-ranges": "bytes", "cache-control": "private, max-age=600" },
    });
  }
  // "bytes=100-" from 100 to the end; "bytes=-500" the last 500.
  let start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2] || 0));
  let end = range[1] && range[2] ? Number(range[2]) : size - 1;
  if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= size) {
    return new Response(null, { status: 416, headers: { "content-range": `bytes */${size}` } });
  }
  start = Math.max(0, start);
  // 8 MB chunks keep scrubbing responsive without over-fetching.
  end = Math.min(end, size - 1, start + 8 * 1024 * 1024 - 1);
  return new Response(Readable.toWeb(createReadStream(file, { start, end })) as ReadableStream, {
    status: 206,
    headers: { "content-type": type, "content-length": String(end - start + 1), "content-range": `bytes ${start}-${end}/${size}`, "accept-ranges": "bytes", "cache-control": "private, max-age=600" },
  });
}

/** HEAD ?id=<course>&lesson=<id>&captions=1 — checks whether sidecar subtitles exist without downloading them. */
export async function HEAD(request: NextRequest) {
  await connection();
  const id = request.nextUrl.searchParams.get("id") ?? "";
  const lesson = request.nextUrl.searchParams.get("lesson") ?? "";
  if (request.nextUrl.searchParams.get("captions") === "1") {
    const cap = await lessonCaptions(id, lesson);
    return new Response(null, { status: cap ? 200 : 404 });
  }
  return new Response(null, { status: 405 });
}

/** POST { id, lesson, time, duration? } — saves playback position for a course video. */
export async function POST(request: NextRequest) {
  if (fromAnotherSite(request)) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!b || typeof b.id !== "string" || typeof b.lesson !== "string" || typeof b.time !== "number") {
    return NextResponse.json({ error: "Bad request" }, { status: 400 });
  }
  await setVideoPosition(b.id, b.lesson, b.time, typeof b.duration === "number" ? b.duration : undefined);
  return NextResponse.json({ ok: true });
}
