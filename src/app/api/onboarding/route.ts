import { connection, type NextRequest, NextResponse } from "next/server";
import { OPENINGS, openingBySlug } from "@/data/openings";
import { EXPERIENCE, type QuizAnswers, QUIZ, prefersLightTheory, styleFromQuiz } from "@/lib/onboarding";
import { getAccounts } from "@/server/games";
import { rankOpenings } from "@/server/insights";
import { getPlayerSetup, savePlayerSetup } from "@/server/onboarding";
import { addOpeningToRepertoire } from "@/server/repertoire";
import { fromAnotherSite } from "@/server/same-origin";

export async function GET() {
  await connection();
  const openings = OPENINGS.filter((o) => o.category !== "trap").map((o) => ({
    slug: o.slug,
    name: o.name,
    side: o.side,
    category: o.category,
    theory: o.theory,
    tagline: o.idea,
  }));
  return NextResponse.json({ setup: await getPlayerSetup(), accounts: await getAccounts(), openings });
}

function answersOf(v: unknown): QuizAnswers | null {
  if (typeof v !== "object" || v === null) return null;
  const a = v as Record<string, unknown>;
  const out = {} as QuizAnswers;
  for (const q of QUIZ) {
    const n = Number(a[q.id]);
    if (![-1, 0, 1].includes(n)) return null;
    out[q.id] = n;
  }
  return out;
}

/**
 * { step: "level", experience }: saves your starting level and mode.
 * { step: "quiz", answers }: saves a provisional style and returns beginner opening lesson suggestions.
 * { step: "repertoire", slugs: string[] }: adds an experienced player's chosen openings to their repertoire.
 * { step: "finish", picks?: { white, vsE4, vsD4 }, firstLesson?: string }: marks onboarding complete.
 * { step: "skip" }: marks onboarding complete and returns "/".
 */
export async function POST(request: NextRequest) {
  if (fromAnotherSite(request)) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!b) return NextResponse.json({ error: "Bad request" }, { status: 400 });

  if (b.step === "level") {
    const e = EXPERIENCE.find((x) => x.id === b.experience);
    if (!e) return NextResponse.json({ error: "Pick one" }, { status: 400 });
    return NextResponse.json(await savePlayerSetup({ level: e.level, experience: e.id }));
  }

  if (b.step === "quiz") {
    const answers = answersOf(b.answers);
    if (!answers) return NextResponse.json({ error: "Answer all four" }, { status: 400 });
    const style = styleFromQuiz(answers);
    const setup = await savePlayerSetup({ quizStyle: style });
    const ranked = rankOpenings(style, setup.level, [], new Set(), { preferLight: prefersLightTheory(answers) });
    const slot = (s: "white" | "vs-e4" | "vs-d4") =>
      ranked
        // Gambits wait until you know how the pieces move; traps and situational counter-lines are lessons, not starter suggestions.
        .filter(
          (r) =>
            r.for === s &&
            r.opening.category !== "trap" &&
            (r.opening.category !== "gambit" || setup.level >= 800) &&
            (s !== "white" || !/^(Against|After)\b/i.test(r.opening.name)),
        )
        .slice(0, 3)
        .map((r) => ({ slug: r.opening.slug, name: r.opening.name, reason: r.reasons[0] }));
    return NextResponse.json({ style, choices: { white: slot("white"), vsE4: slot("vs-e4"), vsD4: slot("vs-d4") } });
  }

  if (b.step === "repertoire") {
    const raw = Array.isArray(b.slugs) ? b.slugs : [];
    const chosen = raw
      .filter((s): s is string => typeof s === "string")
      .slice(0, 12)
      .map((s) => openingBySlug(s))
      .filter((o): o is NonNullable<typeof o> => !!o && o.category !== "trap");
    for (const o of chosen) await addOpeningToRepertoire(o.slug, o.side);
    return NextResponse.json({ added: chosen.length });
  }

  if (b.step === "finish") {
    const picks = (b.picks ?? {}) as Record<string, unknown>;
    const slugs = [picks.white, picks.vsE4, picks.vsD4].filter((s): s is string => typeof s === "string");
    const chosen = slugs.map((s) => openingBySlug(s)).filter((o): o is NonNullable<typeof o> => !!o && o.category !== "trap");
    const addToRepertoire = b.addToRepertoire !== false;
    if (addToRepertoire) {
      for (const o of chosen) await addOpeningToRepertoire(o.slug, o.side);
    }
    await savePlayerSetup({ onboardedAt: new Date().toISOString() });
    if (typeof b.destination === "string" && b.destination.startsWith("/")) {
      return NextResponse.json({ next: b.destination });
    }
    if (typeof b.firstLesson === "string") {
      const o = openingBySlug(b.firstLesson);
      if (o?.chapters[0]) return NextResponse.json({ next: `/learn/${o.slug}/${o.chapters[0].id}` });
    }
    const first = chosen[0];
    return NextResponse.json({ next: first ? `/learn/${first.slug}/${first.chapters[0].id}` : "/" });
  }

  if (b.step === "skip") {
    await savePlayerSetup({ onboardedAt: new Date().toISOString() });
    return NextResponse.json({ next: "/" });
  }
  return NextResponse.json({ error: "Unknown step" }, { status: 400 });
}
