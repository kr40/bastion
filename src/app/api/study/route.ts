import { connection, type NextRequest, NextResponse } from "next/server";
import { addStudy, listStudy, removeStudy } from "@/server/master-games";
import { fromAnotherSite } from "@/server/same-origin";

/** GET → the games you've put aside to study. */
export async function GET() {
  await connection();
  return NextResponse.json(await listStudy());
}

/** { action: "add", db, id, title } or { action: "remove", db, id }. */
export async function POST(request: NextRequest) {
  if (fromAnotherSite(request)) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const dbId = Number(b?.db);
  const id = Number(b?.id);
  if (!Number.isInteger(dbId) || !Number.isInteger(id) || dbId < 0 || id < 1) return NextResponse.json({ error: "Bad request" }, { status: 400 });
  if (b?.action === "add") await addStudy(dbId, id, typeof b.title === "string" ? b.title : `Game ${id}`);
  else if (b?.action === "remove") await removeStudy(dbId, id);
  else return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  return NextResponse.json(await listStudy());
}
