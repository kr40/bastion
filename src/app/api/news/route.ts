import { connection, type NextRequest, NextResponse } from "next/server";
import { newsEnabled, setNewsEnabled } from "@/server/news";
import { fromAnotherSite } from "@/server/same-origin";

/** GET: whether Today shows tournaments and headlines from the internet. */
export async function GET() {
  await connection();
  return NextResponse.json({ enabled: await newsEnabled() });
}

/** POST { enabled }: switches it on or off. */
export async function POST(request: NextRequest) {
  if (fromAnotherSite(request)) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const body = (await request.json().catch(() => null)) as { enabled?: unknown } | null;
  if (typeof body?.enabled !== "boolean") return NextResponse.json({ error: "Bad request" }, { status: 400 });
  await setNewsEnabled(body.enabled);
  return NextResponse.json({ enabled: body.enabled });
}
