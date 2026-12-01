import { type NextRequest, NextResponse } from "next/server";
import { answerCard, suspendCard, unsuspendCard, unsuspendDeck } from "@/server/training";

/**
 * { id, correct, usedHint, shown, tookMs } grades one answer and reschedules the card.
 * { id, action: "suspend" } stops drilling a card; { id, action: "unsuspend" } brings it back.
 * { deck, action: "unsuspendAll" } brings back every hidden card in a deck.
 */
export async function POST(request: NextRequest) {
  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (b?.action === "unsuspendAll" && (b.deck === "opening" || b.deck === "mistake" || b.deck === "punish" || b.deck === "concept")) {
    return NextResponse.json({ restored: await unsuspendDeck(b.deck) });
  }
  if (!b || typeof b.id !== "string") return NextResponse.json({ error: "Bad request" }, { status: 400 });
  try {
    if (b.action === "unsuspend") {
      await unsuspendCard(b.id);
      return NextResponse.json({ ok: true });
    }
    if (b.action === "suspend") {
      await suspendCard(b.id);
      return NextResponse.json({ ok: true });
    }
    if (b.id.startsWith("line:")) {
      return NextResponse.json({ ok: true, synthetic: true });
    }
    const r = await answerCard(b.id, {
      correct: b.correct === true,
      usedHint: b.usedHint === true,
      shown: b.shown === true,
      tookMs: Math.max(0, Math.min(600_000, Number(b.tookMs) || 0)),
    });
    return NextResponse.json(r);
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 404 });
  }
}
