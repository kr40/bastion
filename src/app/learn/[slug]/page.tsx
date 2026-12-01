import { CheckCircle2, Circle, FileText, Timer } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { Board } from "@/components/board/Board";
import { BoardPageSkeleton } from "@/components/board/BoardPageSkeleton";
import { ModelGames, OpeningStats } from "@/components/openings/OpeningStats";
import { AddToRepertoire } from "@/components/prep/AddToRepertoire";
import { ButtonLink } from "@/components/ui/Button";
import { RichText } from "@/components/ui/RichText";
import { Workspace } from "@/components/workspace/Workspace";
import { OPENINGS, openingBySlug } from "@/data/openings";
import { START_FEN, replaySan, uciSquares } from "@/lib/chess/position";
import type { Opening } from "@/lib/openings/types";
import { MoveText } from "@/components/board/MoveText";
import { lessonFit } from "@/server/lesson-fit";
import { getProgress } from "@/server/lessons";
import { GROUP_HEAD } from "@/components/ui/Text";

export function generateStaticParams() {
  return OPENINGS.map((o) => ({ slug: o.slug }));
}

export async function generateMetadata({ params }: PageProps<"/learn/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  return { title: openingBySlug(slug)?.name ?? "Opening" };
}

const RISK_STYLE = {
  Sound: "bg-good-wash text-good",
  Playable: "bg-inaccuracy-wash text-inaccuracy",
  Risky: "bg-blunder-wash text-blunder",
} as const;

const CATEGORY_LABEL = {
  white: "Opening for White",
  "vs-e4": "Defense against 1.e4",
  "vs-d4": "Defense against 1.d4",
  "vs-other": "Defense against other first moves",
  gambit: "Gambit",
  trap: "Trap",
} as const;

async function lessonProgress(o: Opening): Promise<{ done: string[]; next: Opening["chapters"][number] }> {
  await connection();
  const progress: Record<string, string[]> = await getProgress().catch(() => ({}));
  const done = progress[o.slug] ?? [];
  return { done, next: o.chapters.find((c) => !done.includes(c.id)) ?? o.chapters[0] };
}

/** The main action: start, continue or practise again, plus the warm-up once something is learned. */
async function LessonAction({ o }: { o: Opening }) {
  const { done, next } = await lessonProgress(o);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <ButtonLink href={`/learn/${o.slug}/${next.id}`} variant="primary">
        {done.length === 0 ? "Start the lesson" : done.length === o.chapters.length ? "Practice again" : `Continue: ${next.title}`}
      </ButtonLink>
      {done.length > 0 && (
        <ButtonLink href={`/learn/${o.slug}/warm-up`} variant="quiet" icon={<Timer aria-hidden className="size-4" />}>
          Warm up before a game
        </ButtonLink>
      )}
      <span className="ml-auto tabular text-small text-ink-soft">
        {done.length} of {o.chapters.length} done
      </span>
    </div>
  );
}

/** The lesson against your own games of the last 12 months: how often you get it, and where you play something else. */
async function YourGames({ o }: { o: Opening }) {
  await connection();
  const fit = await lessonFit(o.slug).catch(() => null);
  if (!fit || fit.games === 0) return null;
  return (
    <section aria-labelledby="yours-games-heading" className="mb-5 rounded-panel border border-line bg-surface px-4 py-3">
      <h2 id="yours-games-heading" className={GROUP_HEAD}>
        In your games
      </h2>
      <p className="mt-1 text-small text-ink-soft">
        You reached this opening{" "}
        <span className="tabular font-semibold text-ink">
          {fit.games} {fit.games === 1 ? "time" : "times"}
        </span>{" "}
        in the last 12 months{fit.score !== null && (
          <>
            {" "}
            and scored <span className={`tabular font-semibold ${fit.games >= 10 && fit.score < 45 ? "text-blunder" : fit.games >= 10 && fit.score > 55 ? "text-good" : "text-ink"}`}>{fit.score}%</span>
          </>
        )}
        .
      </p>
      {fit.leaves.length > 0 && (
        <ul className="mt-2 flex flex-col gap-1.5 text-small">
          {fit.leaves.map((l) => (
            <li key={l.fen}>
              At move {l.moveNo.replace(/[.…]/g, "")} you {l.playedGames * 2 >= l.reached ? "usually" : "often"} play{" "}
              <span className="font-semibold">
                {l.moveNo}
                <MoveText san={l.played} />
              </span>{" "}
              <span className="tabular text-ink-soft">
                ({l.playedGames} of {l.reached} games, {l.playedScore}%)
              </span>
              . The lesson plays{" "}
              <span className="font-semibold">
                <MoveText san={l.lesson} />
              </span>
              {l.lessonGames > 0 && l.lessonScore !== null ? (
                <span className="tabular text-ink-soft">
                  , which scored {l.lessonScore}% in your {l.lessonGames} {l.lessonGames === 1 ? "game" : "games"} with it
                </span>
              ) : (
                <span className="text-ink-soft">, which you haven&apos;t tried yet</span>
              )}
              .
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

async function Chapters({ o }: { o: Opening }) {
  const { done } = await lessonProgress(o); // marks the render dynamic before anything reads the clock
  const fit = await lessonFit(o.slug).catch(() => null);
  return (
    <ol className="border-t border-line">
      {o.chapters.map((c, i) => {
        const finished = done.includes(c.id);
        return (
          <li key={c.id} className="border-b border-line">
            <Link href={`/learn/${o.slug}/${c.id}`} className="flex items-center gap-3 px-1 py-2.5 hover:bg-surface-sunk">
              {finished ? (
                <CheckCircle2 aria-label="Done" className="size-4.5 shrink-0 text-good" />
              ) : (
                <Circle aria-label="Not done yet" className="size-4.5 shrink-0 text-ink-faint" />
              )}
              <span className="min-w-0 flex-1">
                <span className="block text-body font-semibold">
                  {i + 1}. {c.title}
                </span>
                <span className="block truncate text-small text-ink-soft">
                  {c.side === "white" ? "White" : "Black"}. {c.intro.split(". ")[0].replace(/\.$/, "")}.
                </span>
              </span>
              {(fit?.chapters[c.id]?.reached ?? 0) > 0 && (
                <span className="tabular shrink-0 text-right text-small text-ink-soft" title="Your games in the last 12 months that reached this line, and your score in them">
                  {fit!.chapters[c.id].reached} {fit!.chapters[c.id].reached === 1 ? "game" : "games"}
                  {fit!.chapters[c.id].score !== null && `, ${fit!.chapters[c.id].score}%`}
                </span>
              )}
            </Link>
          </li>
        );
      })}
    </ol>
  );
}

async function OpeningPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const o = openingBySlug(slug);
  if (!o) notFound();
  const moves = replaySan(START_FEN, o.tabiya);
  const fen = moves.at(-1)!.fen;
  const last = uciSquares(moves.at(-1)!.uci);

  const plans = (
    <div className="flex flex-col gap-6">
      {o.gambit && (
        <section aria-labelledby="gambit-heading">
          <h2 id="gambit-heading" className={GROUP_HEAD}>
            The deal
          </h2>
          <dl className="mt-2 grid gap-x-6 gap-y-2.5 text-body sm:grid-cols-2">
            <div>
              <dt className="text-small text-ink-soft">You give</dt>
              <dd>{o.gambit.gives}</dd>
            </div>
            <div>
              <dt className="text-small text-ink-soft">You get</dt>
              <dd>{o.gambit.gets}</dd>
            </div>
            <div>
              <dt className="text-small text-ink-soft">If they accept</dt>
              <dd>{o.gambit.accepted}</dd>
            </div>
            <div>
              <dt className="text-small text-ink-soft">If they decline</dt>
              <dd>{o.gambit.declined}</dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-small text-ink-soft">When it hasn&apos;t worked</dt>
              <dd>{o.gambit.bailout}</dd>
            </div>
          </dl>
        </section>
      )}
      {o.trap && (
        <section aria-labelledby="trap-heading">
          <h2 id="trap-heading" className={GROUP_HEAD}>
            How the trap works
          </h2>
          <dl className="mt-2 grid gap-2.5 text-body">
            <div>
              <dt className="text-small text-ink-soft">The bait</dt>
              <dd>{o.trap.bait}</dd>
            </div>
            <div>
              <dt className="text-small text-ink-soft">The punishment</dt>
              <dd>{o.trap.punish}</dd>
            </div>
          </dl>
        </section>
      )}
      <div className="grid gap-6 sm:grid-cols-2">
        <section aria-labelledby="yours-heading">
          <h2 id="yours-heading" className={GROUP_HEAD}>
            Your plans
          </h2>
          <ul className="mt-2 flex list-disc flex-col gap-1 pl-5 text-body marker:text-brass">
            {o.plans.you.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </section>
        <section aria-labelledby="theirs-heading">
          <h2 id="theirs-heading" className={GROUP_HEAD}>
            Your opponent&apos;s
          </h2>
          <ul className="mt-2 flex list-disc flex-col gap-1 pl-5 text-body marker:text-ink-faint">
            {o.plans.them.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );

  const practice = (
    <div className="flex flex-col gap-8">
      <OpeningStats fen={fen} side={o.side} />
      <section aria-labelledby="games-heading">
        <h2 id="games-heading" className={GROUP_HEAD}>
          Model games
        </h2>
        <div className="mt-2">
          <ModelGames fen={fen} />
        </div>
      </section>
    </div>
  );

  return (
    <Workspace
      board={<Board fen={fen} orientation={o.side} lastMove={last} arrows={o.arrows} label={`${o.name}: the starting position.`} sound={false} />}
      underBoard={<p className="tabular text-small text-ink-soft">{o.tabiya.map((s, i) => `${i % 2 === 0 ? `${i / 2 + 1}.` : ""}${s}`).join(" ")}</p>}
      back={{ href: "/learn", label: "Openings", remember: "learn" }}
      eyebrow={
        <span className="flex flex-wrap items-center gap-2">
          {CATEGORY_LABEL[o.category]}
          {o.risk && <span className={`rounded-full px-2 py-0.5 text-caption font-semibold ${RISK_STYLE[o.risk]}`}>{o.risk}</span>}
        </span>
      }
      title={o.name}
      meta={`${o.style}. ${o.theory} theory. You play ${o.side === "white" ? "White" : "Black"}.`}
      actions={
        <ButtonLink href={`/learn/${o.slug}/sheet`} variant="quiet" icon={<FileText aria-hidden className="size-4" />}>
          Prep sheet
        </ButtonLink>
      }
      top={
        <div className="flex flex-col gap-3">
          <p className="text-body">
            <RichText text={o.idea} />
          </p>
          {o.category !== "trap" && <AddToRepertoire slug={o.slug} sides={[...new Set(o.chapters.map((c) => c.side))]} />}
        </div>
      }
      storageKey="opening"
      tabs={[
        {
          id: "lessons",
          label: "Lessons",
          badge: o.chapters.length,
          content: (
            <Suspense fallback={<div className="skeleton h-40 w-full" />}>
              <YourGames o={o} />
              <Chapters o={o} />
            </Suspense>
          ),
        },
        { id: "plans", label: o.gambit ? "Plans and the deal" : o.trap ? "The trap" : "Plans", content: plans },
        { id: "practice", label: "In practice", content: practice },
      ]}
      footer={
        <Suspense fallback={<div className="skeleton h-10 w-48" />}>
          <LessonAction o={o} />
        </Suspense>
      }
    />
  );
}

export default function Page({ params }: PageProps<"/learn/[slug]">) {
  return (
    <Suspense fallback={<BoardPageSkeleton />}>
      <OpeningPage params={params} />
    </Suspense>
  );
}
