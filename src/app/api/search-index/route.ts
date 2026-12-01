import { NextResponse } from "next/server";
import { OPENINGS } from "@/data/openings";
import { syllabus } from "@/data/syllabus";

const openings = OPENINGS.map((o) => ({ slug: o.slug, name: o.name, side: o.side }));
const lessons = syllabus()
  .filter((i) => !["Openings", "Gambits", "Traps"].includes(i.subject))
  .map((i) => ({ name: i.name, href: i.href, subject: i.subject === "Games" ? "Famous game" : i.subject }));

/** Static openings & lessons search index, fetched lazily when Ctrl+K opens instead of embedded in every route's HTML. */
export async function GET() {
  return NextResponse.json({ openings, lessons }, { headers: { "cache-control": "public, max-age=3600" } });
}
