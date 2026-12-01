import { type NextRequest, NextResponse } from "next/server";
import { lessonLink } from "@/server/lesson-link";

/**
 * POST { name, sans }   the library's lesson on the opening of these moves (or of this name), if it has
 * one: { lesson: { slug, name } | null }. Asked by the screens that show an opening's name, so the
 * name can lead to its lesson.
 */
export async function POST(request: NextRequest) {
  const b = (await request.json().catch(() => null)) as { name?: unknown; sans?: unknown } | null;
  const name = typeof b?.name === "string" ? b.name.slice(0, 120) : null;
  const sans = Array.isArray(b?.sans) ? b.sans.filter((x): x is string => typeof x === "string" && x.length <= 10).slice(0, 40) : [];
  return NextResponse.json({ lesson: lessonLink(name, sans) });
}
