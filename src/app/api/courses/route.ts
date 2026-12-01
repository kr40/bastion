import { type NextRequest, NextResponse } from "next/server";
import { connection } from "next/server";
import { addPgnCourse, getExercise, markRead, recordExercise, removePgnCourse, setCourseVideoDir } from "@/server/courses";
import { fromAnotherSite } from "@/server/same-origin";

/**
 * My courses (PLAN-4 phase 35).
 * GET ?id=<course>&n=<exercise>            one exercise with its place in the course and your record on it
 * POST { id, n, mistakes, shown }          records that you finished it
 * POST { action: "read", id, section }     marks a section of the book as read
 * POST { action: "pgn", title, pgn }       makes a course from a PGN file's text
 * POST { action: "remove", id }            removes a course that was made from a PGN
 */
export async function GET(request: NextRequest) {
  await connection();
  const id = request.nextUrl.searchParams.get("id") ?? "";
  const n = Number(request.nextUrl.searchParams.get("n"));
  if (!id || !Number.isInteger(n)) return NextResponse.json({ error: "Bad request" }, { status: 400 });
  const view = await getExercise(id, n);
  if (!view) return NextResponse.json({ error: "That exercise isn't in the course." }, { status: 404 });
  return NextResponse.json(view);
}

export async function POST(request: NextRequest) {
  if (fromAnotherSite(request)) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (b?.action === "pgn") {
    const title = typeof b.title === "string" ? b.title.trim().slice(0, 100) : "";
    const pgn = typeof b.pgn === "string" ? b.pgn : "";
    if (!title) return NextResponse.json({ error: "Give the course a name." }, { status: 400 });
    if (!pgn.trim()) return NextResponse.json({ error: "Choose a PGN file, or paste its text." }, { status: 400 });
    if (pgn.length > 20_000_000) return NextResponse.json({ error: "That file is over 20 MB. Split it into parts." }, { status: 400 });
    try {
      return NextResponse.json(addPgnCourse(title, pgn));
    } catch (e) {
      return NextResponse.json({ error: (e as Error).message }, { status: 400 });
    }
  }
  if (b?.action === "remove" && typeof b.id === "string") {
    return removePgnCourse(b.id) ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "Only a course made from a PGN can be removed here." }, { status: 400 });
  }
  if (b?.action === "videoDir" && typeof b.id === "string" && typeof b.dir === "string") {
    try {
      return NextResponse.json(await setCourseVideoDir(b.id, b.dir));
    } catch (e) {
      return NextResponse.json({ error: (e as Error).message }, { status: 400 });
    }
  }
  if (b?.action === "read" && typeof b.id === "string" && typeof b.section === "string") {
    try {
      await markRead(b.id, b.section);
      return NextResponse.json({ ok: true });
    } catch (e) {
      return NextResponse.json({ error: (e as Error).message }, { status: 400 });
    }
  }
  if (!b || typeof b.id !== "string" || typeof b.n !== "number" || !Number.isInteger(b.n) || typeof b.mistakes !== "number") {
    return NextResponse.json({ error: "Bad request" }, { status: 400 });
  }
  try {
    return NextResponse.json(await recordExercise(b.id, b.n, b.mistakes, b.shown === true));
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
