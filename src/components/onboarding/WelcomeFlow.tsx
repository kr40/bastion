"use client";

import { RegionPanel } from "@/components/settings/RegionPanel";
import { Check } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Figurine } from "@/components/board/MoveText";
import { BackLink } from "@/components/ui/BackLink";
import { Button } from "@/components/ui/Button";
import { EXPERIENCE, type ExperienceId, QUIZ, type QuizAnswers, isAdvancedExperience } from "@/lib/onboarding";
import { setChoice } from "@/lib/prefs";
import { FIELD_LABEL } from "@/components/ui/Text";
import { type OnboardingOpening, RepertoirePicker } from "./RepertoirePicker";
import { SetupChecklist } from "./SetupChecklist";

type Choice = { slug: string; name: string; reason: string };
type Choices = { white: Choice[]; vsE4: Choice[]; vsD4: Choice[] };

const STYLE_WORD = { attacking: "attacking", solid: "solid", balanced: "balanced" } as const;
const USER_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{1,29}$/;

async function post(body: Record<string, unknown>) {
  const res = await fetch("/api/onboarding", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error ?? "Something went wrong");
  return res.json();
}

function Option({ checked, onSelect, label, note, name }: { checked: boolean; onSelect: () => void; label: string; note?: string; name: string }) {
  return (
    <label
      className={`flex cursor-pointer items-center gap-4 rounded-panel border px-5 py-4 transition-colors ${
        checked ? "border-brass bg-surface" : "border-line-strong hover:border-ink-soft"
      }`}
    >
      <input type="radio" name={name} checked={checked} onChange={onSelect} className="size-4 shrink-0 accent-[var(--brass)]" />
      <span className="min-w-0">
        <span className="block text-body font-semibold">{label}</span>
        {note && <span className="block text-small text-ink-soft">{note}</span>}
      </span>
    </label>
  );
}

/**
 * Generalized product onboarding wizard:
 *  0. Experience & region (sets Learner <1200 vs Advanced 1200+ mode)
 *  1. Chess.com and/or Lichess accounts (background game import)
 *  2. Branches by level:
 *       - Advanced (1200+): pick your own opening repertoire or import a PGN
 *       - Beginner (<1200): optional 4-question style quiz (no Repertoire builder)
 *  3. Tools & extras: live status + links + one-click setup for Stockfish,
 *     tablebases, puzzles, databases, Polyglot books, Maia-3, and API keys.
 */
export function WelcomeFlow({ initialStep = 0 }: { initialStep?: number }) {
  const router = useRouter();
  const [step, setStep] = useState(initialStep);
  const [alreadyOnboarded, setAlreadyOnboarded] = useState(false);
  const [experience, setExperience] = useState<ExperienceId | null>(null);
  const [chesscom, setChesscom] = useState("");
  const [lichess, setLichess] = useState("");
  const [importing, setImporting] = useState<string[]>([]);
  const [importError, setImportError] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);

  // Beginner style track (also optional fallback for advanced players who want suggestions)
  const [useQuizForAdvanced, setUseQuizForAdvanced] = useState(false);
  const [answers, setAnswers] = useState<Partial<QuizAnswers>>({});
  const [quizResult, setQuizResult] = useState<{ style: keyof typeof STYLE_WORD; choices: Choices } | null>(null);
  const [picks, setPicks] = useState<{ white?: string; vsE4?: string; vsD4?: string }>({});

  // Advanced repertoire track
  const [openings, setOpenings] = useState<OnboardingOpening[]>([]);
  const [selectedSlugs, setSelectedSlugs] = useState<Set<string>>(() => new Set());
  const [pgnNotes, setPgnNotes] = useState<string[]>([]);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    fetch("/api/onboarding")
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { setup?: { experience?: string; onboardedAt?: string | null } | null; accounts?: { chesscom?: string | null; lichess?: string | null }; openings?: OnboardingOpening[] } | null) => {
        if (!live || !d) return;
        if (d.setup?.onboardedAt) setAlreadyOnboarded(true);
        if (d.setup?.experience && EXPERIENCE.some((x) => x.id === d.setup?.experience)) {
          setExperience(d.setup.experience as ExperienceId);
        }
        if (d.accounts?.chesscom) setChesscom(d.accounts.chesscom);
        if (d.accounts?.lichess) setLichess(d.accounts.lichess);
        if (Array.isArray(d.openings)) setOpenings(d.openings);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  const advanced = isAdvancedExperience(experience);
  const steps = ["Experience", "Your games", advanced ? "Repertoire" : "Your style", "Tools & extras"];

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const toggleSlug = (slug: string) => {
    setSelectedSlugs((prev) => {
      const next = new Set(prev);
      if (next.has(slug)) next.delete(slug);
      else if (next.size < 12) next.add(slug);
      return next;
    });
  };

  const startImports = () => {
    const c = chesscom.trim();
    const l = lichess.trim();
    if (!c && !l) {
      setStep(2);
      return;
    }
    if ((c && !USER_RE.test(c)) || (l && !USER_RE.test(l))) {
      setNameError("Usernames are 2 to 30 letters, numbers, - and _, with no spaces.");
      return;
    }
    setNameError(null);
    setImportError(null);
    const queued: { source: "chesscom" | "lichess"; label: string; name: string }[] = [];
    if (c) queued.push({ source: "chesscom", label: "Chess.com", name: c });
    if (l) queued.push({ source: "lichess", label: "Lichess", name: l });
    setImporting(queued.map((q) => `${q.label} (${q.name})`));
    for (const q of queued) {
      void fetch("/api/import", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ source: q.source, username: q.name, max: 20 }),
        keepalive: true,
      })
        .then(async (res) => {
          if (res.ok) return;
          const j = (await res.json().catch(() => ({}))) as { error?: string };
          setImportError(j.error ?? `Couldn't import games for ${q.name} from ${q.label}.`);
        })
        .catch(() => {
          setImportError(`Couldn't reach the server to import games for ${q.name}.`);
        });
    }
    setStep(2);
  };

  const finishSetup = (destination?: string, firstLesson?: string) =>
    run(async () => {
      const res = (await post({
        step: "finish",
        picks: advanced ? {} : picks,
        addToRepertoire: false,
        destination,
        firstLesson,
      })) as { next: string };
      router.push(res.next);
    });

  const quizDone = QUIZ.every((q) => answers[q.id] !== undefined);
  const showQuizStep = !advanced || useQuizForAdvanced;

  return (
    <div className="mx-auto flex min-h-dvh max-w-[700px] flex-col px-4 py-8 sm:py-12">
      <div className="flex items-center justify-between gap-4">
        <Link href="/" className="inline-flex items-center gap-2.5">
          <span aria-hidden className="grid size-8 place-items-center rounded-[3px] bg-frame text-[22px] leading-none">
            <Figurine role="knight" color="white" />
          </span>
          <span className="font-display text-[1.375rem] leading-none">Bastion</span>
        </Link>
        {alreadyOnboarded ? (
          <Link href="/" className="text-small text-ink-soft underline-offset-4 hover:text-ink hover:underline">
            Back to Today
          </Link>
        ) : (
          <button
            type="button"
            onClick={() => run(async () => router.push((await post({ step: "skip" })).next))}
            className="text-small text-ink-soft underline-offset-4 hover:text-ink hover:underline"
          >
            Skip setup
          </button>
        )}
      </div>

      <ol className="mt-8 flex gap-2" aria-label="Setup steps">
        {steps.map((s, i) => (
          <li key={s} className="flex-1">
            <span className={`block h-1 rounded-full ${i < step ? "bg-good" : i === step ? "bg-brass" : "bg-line-strong"}`} />
            <span className={`mt-1.5 block text-caption ${i === step ? "font-semibold text-ink" : "text-ink-faint"}`}>
              {s}
              {i === step && <span className="sr-only"> (current step)</span>}
            </span>
          </li>
        ))}
      </ol>

      <div className="mt-9 flex-1" aria-live="polite">
        {/* Step 0: Experience & Region */}
        {step === 0 && (
          <section>
            <h1 className="text-[1.75rem] leading-[1.15] sm:text-h2">How long have you played chess?</h1>
            <p className="mt-2 text-body text-ink-soft">
              This tunes puzzles, lessons, and menus for your level. You can switch between Learner and Advanced mode anytime in Settings.
            </p>
            <fieldset className="mt-6 flex flex-col gap-3">
              <legend className="sr-only">Your playing level</legend>
              {EXPERIENCE.map((e) => (
                <Option key={e.id} name="experience" checked={experience === e.id} onSelect={() => setExperience(e.id)} label={e.label} note={e.note} />
              ))}
            </fieldset>
            <div className="mt-8">
              <h2 className="text-body font-semibold">Where are you?</h2>
              <p className="mt-1 text-small text-ink-soft">Sets local date/time formatting and your daily streak clock. Stays on the Bastion host.</p>
              <div className="mt-3">
                <RegionPanel compact />
              </div>
            </div>
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <Button
                variant="primary"
                size="lg"
                disabled={!experience || busy}
                onClick={() =>
                  run(async () => {
                    await post({ step: "level", experience });
                    setChoice("experience", isAdvancedExperience(experience) ? "advanced" : "learner");
                    setStep(1);
                  })
                }
              >
                Continue
              </Button>
              <Link href="/settings#accounts" className="text-small text-ink-soft underline-offset-4 hover:text-ink hover:underline">
                Restore an existing backup
              </Link>
            </div>
          </section>
        )}

        {/* Step 1: Online accounts */}
        {step === 1 && (
          <section>
            <h1 className="text-[1.75rem] leading-[1.15] sm:text-h2">Connect your online games</h1>
            <p className="mt-2 text-body text-ink-soft">
              Enter your Chess.com and/or Lichess username. Bastion reads only public games and analyzes them in the background so your insights and mistake drills are ready.
            </p>
            <form
              className="mt-6 flex flex-col gap-4"
              onSubmit={(e) => {
                e.preventDefault();
                startImports();
              }}
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="welcome-chesscom" className={`block ${FIELD_LABEL}`}>
                    Chess.com username
                  </label>
                  <input
                    id="welcome-chesscom"
                    value={chesscom}
                    onChange={(e) => {
                      setChesscom(e.target.value);
                      setNameError(null);
                    }}
                    placeholder="Optional"
                    autoCapitalize="off"
                    spellCheck={false}
                    className="mt-1.5 h-11 w-full rounded-control border border-line-strong bg-paper px-3 text-body outline-none focus:border-brass"
                  />
                </div>
                <div>
                  <label htmlFor="welcome-lichess" className={`block ${FIELD_LABEL}`}>
                    Lichess username
                  </label>
                  <input
                    id="welcome-lichess"
                    value={lichess}
                    onChange={(e) => {
                      setLichess(e.target.value);
                      setNameError(null);
                    }}
                    placeholder="Optional"
                    autoCapitalize="off"
                    spellCheck={false}
                    className="mt-1.5 h-11 w-full rounded-control border border-line-strong bg-paper px-3 text-body outline-none focus:border-brass"
                  />
                </div>
              </div>
              {nameError && (
                <p role="alert" className="text-small text-blunder">
                  {nameError}
                </p>
              )}
              <div className="mt-4 flex flex-wrap items-center gap-4">
                <Button type="submit" variant="primary" size="lg">
                  {chesscom.trim() || lichess.trim() ? "Connect & continue" : "Continue without an account"}
                </Button>
                {(chesscom.trim() || lichess.trim()) && (
                  <Button type="button" variant="secondary" size="lg" onClick={() => setStep(2)}>
                    Skip for now
                  </Button>
                )}
                <BackLink onClick={() => setStep(0)} label="Back" />
              </div>
            </form>
          </section>
        )}

        {importError && step >= 2 && (
          <div role="alert" className="mb-6 rounded-panel border border-blunder/40 bg-surface px-5 py-4">
            <p className="text-body font-semibold">Games couldn&apos;t be imported</p>
            <p className="mt-1 text-small text-ink-soft">
              {importError} You can continue and connect your account later from My Games.
            </p>
            <button
              type="button"
              onClick={() => {
                setImportError(null);
                setStep(1);
              }}
              className="mt-2 text-small font-semibold text-brass-text underline-offset-4 hover:underline"
            >
              Check the username
            </button>
          </div>
        )}

        {/* Step 2 (Advanced 1200+): Opening Repertoire Picker / PGN Import */}
        {step === 2 && !showQuizStep && (
          <section>
            <h1 className="text-[1.75rem] leading-[1.15] sm:text-h2">Your opening repertoire</h1>
            <p className="mt-2 text-body text-ink-soft">
              {importing.length > 0 ? `Importing games from ${importing.join(" and ")} in the background. ` : ""}
              Pick the openings you play (or want to learn), or import an existing PGN repertoire. You can refine or expand every line later in My repertoire.
            </p>
            <div className="mt-6">
              <RepertoirePicker
                openings={openings}
                selected={selectedSlugs}
                onToggle={toggleSlug}
                onPgnImported={(msg) => setPgnNotes((prev) => [...prev, msg])}
              />
            </div>
            {pgnNotes.length > 0 && (
              <p className="mt-3 text-small text-good">{pgnNotes[pgnNotes.length - 1]}</p>
            )}
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <Button
                variant="primary"
                size="lg"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    if (selectedSlugs.size > 0) {
                      await post({ step: "repertoire", slugs: [...selectedSlugs] });
                    }
                    setStep(3);
                  })
                }
              >
                {busy
                  ? "Saving…"
                  : selectedSlugs.size > 0
                    ? `Add ${selectedSlugs.size} opening${selectedSlugs.size === 1 ? "" : "s"} & continue`
                    : "Continue"}
              </Button>
              <button
                type="button"
                onClick={() => setUseQuizForAdvanced(true)}
                className="text-small text-ink-soft underline-offset-4 hover:text-ink hover:underline"
              >
                Want suggestions? Take the style quiz
              </button>
              <BackLink onClick={() => setStep(1)} label="Back" />
            </div>
          </section>
        )}

        {/* Step 2 (Beginner <1200, or Advanced opting into style quiz): Style Quiz + Starter Lesson Suggestions */}
        {step === 2 && showQuizStep && !quizResult && (
          <section>
            <h1 className="text-[1.75rem] leading-[1.15] sm:text-h2">How do you like to play?</h1>
            <p className="mt-2 text-body text-ink-soft">
              {importing.length > 0 ? `Importing games from ${importing.join(" and ")} in the background. ` : ""}
              Four quick questions so Bastion can recommend beginner-friendly opening lessons that match your instincts.
            </p>
            <div className="mt-6 flex flex-col gap-6">
              {QUIZ.map((q, qi) => (
                <fieldset key={q.id}>
                  <legend className="text-body font-semibold">
                    {qi + 1}. {q.question}
                  </legend>
                  <div className="mt-2 flex flex-col gap-2">
                    {q.options.map((o) => (
                      <Option key={o.label} name={q.id} checked={answers[q.id] === o.value} onSelect={() => setAnswers({ ...answers, [q.id]: o.value })} label={o.label} />
                    ))}
                  </div>
                </fieldset>
              ))}
            </div>
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <Button
                variant="primary"
                size="lg"
                disabled={!quizDone || busy}
                onClick={() =>
                  run(async () => {
                    const r = (await post({ step: "quiz", answers })) as { style: keyof typeof STYLE_WORD; choices: Choices };
                    setQuizResult(r);
                    setPicks({ white: r.choices.white[0]?.slug, vsE4: r.choices.vsE4[0]?.slug, vsD4: r.choices.vsD4[0]?.slug });
                  })
                }
              >
                See recommendations
              </Button>
              <Button variant="secondary" size="lg" onClick={() => setStep(3)}>
                Skip quiz
              </Button>
              {advanced && (
                <button
                  type="button"
                  onClick={() => setUseQuizForAdvanced(false)}
                  className="text-small text-ink-soft underline-offset-4 hover:text-ink hover:underline"
                >
                  Pick my own repertoire instead
                </button>
              )}
              <BackLink onClick={() => setStep(1)} label="Back" />
            </div>
          </section>
        )}

        {step === 2 && showQuizStep && quizResult && (
          <section>
            <h1 className="text-[1.75rem] leading-[1.15] sm:text-h2">Starter lessons for your style</h1>
            <p className="mt-2 text-body text-ink-soft">
              You lean <span className="font-semibold text-ink">{STYLE_WORD[quizResult.style]}</span>. Here are three friendly opening lessons to explore first — swap any you prefer.
            </p>
            <div className="mt-6 flex flex-col gap-4">
              {(
                [
                  ["white", "As White"],
                  ["vsE4", "Against 1.e4"],
                  ["vsD4", "Against 1.d4"],
                ] as const
              ).map(([key, label]) => {
                const list = quizResult.choices[key];
                const chosen = list.find((c) => c.slug === picks[key]) ?? list[0];
                if (!chosen) return null;
                return (
                  <div key={key} className="rounded-panel border border-line bg-surface p-5">
                    <p className="text-small font-semibold text-ink-soft">{label}</p>
                    <p className="mt-1 flex items-center gap-2 font-display text-h3">
                      <Check aria-hidden className="size-5 text-good" />
                      {chosen.name}
                    </p>
                    <p className="mt-1 text-body">{chosen.reason}</p>
                    {list.length > 1 && (
                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <label htmlFor={`swap-${key}`} className="text-small text-ink-soft">
                          Swap for
                        </label>
                        <select
                          id={`swap-${key}`}
                          value={chosen.slug}
                          onChange={(e) => setPicks({ ...picks, [key]: e.target.value })}
                          className="h-9 min-w-0 max-w-full rounded-control border border-line-strong bg-paper px-2 text-small outline-none focus:border-brass"
                        >
                          {list.map((c) => (
                            <option key={c.slug} value={c.slug}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <Button
                variant="primary"
                size="lg"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    // Only add to repertoire when in Advanced mode; Learners explore directly from Lessons.
                    if (advanced) {
                      const slugs = [picks.white, picks.vsE4, picks.vsD4].filter((s): s is string => Boolean(s));
                      if (slugs.length) await post({ step: "repertoire", slugs });
                    }
                    setStep(3);
                  })
                }
              >
                Continue to tools &amp; extras
              </Button>
              <BackLink onClick={() => setQuizResult(null)} label="Retake quiz" />
            </div>
          </section>
        )}

        {/* Step 3: Generalized Setup Checklist (Engines, Tablebases, Puzzles, Databases, Books, Maia-3, APIs) */}
        {step === 3 && (
          <section>
            <h1 className="text-[1.75rem] leading-[1.15] sm:text-h2">Optional tools &amp; downloads</h1>
            <p className="mt-2 text-body text-ink-soft">
              Bastion already works right now with built-in Stockfish, starter puzzles, and online tablebases. Set up any of these extras now or anytime later from Settings.
            </p>
            <div className="mt-6">
              <SetupChecklist />
            </div>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Button variant="primary" size="lg" disabled={busy} onClick={() => void finishSetup("/")}>
                {busy ? "Finishing…" : "Finish setup & open Today"}
              </Button>
              {!advanced && picks.white && (
                <Button variant="secondary" size="lg" disabled={busy} onClick={() => void finishSetup(undefined, picks.white)}>
                  Start first lesson
                </Button>
              )}
              {advanced && (selectedSlugs.size > 0 || pgnNotes.length > 0) && (
                <Button variant="secondary" size="lg" disabled={busy} onClick={() => void finishSetup("/learn/repertoire")}>
                  Open My repertoire
                </Button>
              )}
              <BackLink onClick={() => setStep(2)} label="Back" />
            </div>
          </section>
        )}

        {error && <p className="mt-4 text-body text-blunder">{error}</p>}
      </div>
    </div>
  );
}
