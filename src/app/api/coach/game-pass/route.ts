import { connection, type NextRequest, NextResponse } from "next/server";
import { passPlan, runPass } from "@/server/coach/game-pass";
import { fromAnotherSite } from "@/server/same-origin";

const ID = /^[a-z]+-[A-Za-z0-9_-]{4,40}$/;

/** GET ?id= → how many of your mistakes in the game the coach would explain, and roughly what it costs. Sends nothing to the coach. */
export async function GET(request: NextRequest) {
  await connection();
  const id = request.nextUrl.searchParams.get("id") ?? "";
  if (!ID.test(id)) return NextResponse.json({ error: "Bad request" }, { status: 400 });
  return NextResponse.json(await passPlan(id));
}

/** { id } → the coach writes the explanations (only after you've seen the plan and said yes). */
export async function POST(request: NextRequest) {
  if (fromAnotherSite(request)) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const b = (await request.json().catch(() => null)) as { id?: unknown } | null;
  const id = typeof b?.id === "string" ? b.id : "";
  if (!ID.test(id)) return NextResponse.json({ error: "Bad request" }, { status: 400 });
  try {
    return NextResponse.json(await runPass(id));
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "The coach couldn't be reached." }, { status: 400 });
  }
}
