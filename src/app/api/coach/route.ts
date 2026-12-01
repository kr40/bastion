import { connection, type NextRequest, NextResponse } from "next/server";
import type { CoachEvent, ScreenContext } from "@/lib/coach/types";
import { ask, deleteThread, threadMessages } from "@/server/coach/chat";
import { coachAvailable } from "@/server/coach/config";

/** GET → { available }; GET ?thread=id → that conversation's messages. */
export async function GET(request: NextRequest) {
  await connection();
  const id = request.nextUrl.searchParams.get("thread");
  if (id) return NextResponse.json(await threadMessages(id));
  return NextResponse.json({ available: await coachAvailable() });
}

function contextOf(v: unknown): ScreenContext | null {
  if (typeof v !== "object" || v === null) return null;
  const c = v as Record<string, unknown>;
  if (typeof c.screen !== "string") return null;
  const s = (x: unknown, max: number) => (typeof x === "string" ? x.slice(0, max) : undefined);
  return {
    screen: c.screen.slice(0, 60),
    fen: s(c.fen, 120),
    moves: Array.isArray(c.moves) ? c.moves.filter((m): m is string => typeof m === "string" && /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(m)).slice(0, 400) : undefined,
    orientation: c.orientation === "white" || c.orientation === "black" ? c.orientation : undefined,
    gameId: s(c.gameId, 60),
    opening: s(c.opening, 80),
    note: s(c.note, 400),
  };
}

/**
 * { question, threadId?, context? } asks the coach. The answer streams back
 * as server-sent events (CoachEvent JSON per event).
 */
export async function POST(request: NextRequest) {
  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const question = typeof b?.question === "string" ? b.question.trim().slice(0, 2000) : "";
  if (!question) return NextResponse.json({ error: "Ask a question first." }, { status: 400 });
  const threadId = typeof b?.threadId === "string" ? b.threadId : null;
  const context = contextOf(b?.context);

  const encoder = new TextEncoder();
  let closed = false;
  const body = new ReadableStream({
    async start(controller) {
      const emit = (e: CoachEvent) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(e)}\n\n`));
        } catch {
          closed = true;
        }
      };
      try {
        await ask({ threadId, question, context }, emit, request.signal);
      } catch (err) {
        emit({ type: "error", message: (err as Error).message || "The coach ran into a problem." });
      } finally {
        if (!closed) {
          closed = true;
          try {
            controller.close();
          } catch {}
        }
      }
    },
    cancel() {
      closed = true;
    },
  });
  return new Response(body, { headers: { "content-type": "text/event-stream", "cache-control": "no-cache, no-transform" } });
}

export async function DELETE(request: NextRequest) {
  const id = request.nextUrl.searchParams.get("thread");
  if (!id) return NextResponse.json({ error: "Missing thread" }, { status: 400 });
  await deleteThread(id);
  return NextResponse.json({ ok: true });
}
