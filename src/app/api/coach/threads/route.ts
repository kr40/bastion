import { connection, NextResponse } from "next/server";
import { listThreads } from "@/server/coach/chat";

export async function GET() {
  await connection();
  return NextResponse.json(await listThreads());
}
