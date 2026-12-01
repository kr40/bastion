import { revalidatePath } from "next/cache";
import { type NextRequest, NextResponse } from "next/server";
import { buildToday, setBudget } from "@/server/today";

/** POST { budget: 15 | 30 | 45 } sets how many minutes today's training queue is sized for, and returns the fitted queue. */
export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as { budget?: unknown } | null;
  try {
    await setBudget(Number(body?.budget));
    revalidatePath("/");
    const today = await buildToday();
    return NextResponse.json({
      ok: true,
      queue: { budget: today.budget, steps: today.steps, minutes: today.minutes, next: today.next },
    });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
