import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { ButtonLink } from "@/components/ui/Button";
import { Disclosure } from "@/components/ui/Disclosure";
import { RowTag } from "@/components/ui/LessonList";
import { Why } from "@/components/ui/More";
import { PageHeader } from "@/components/ui/PageHeader";
import { ShareBar } from "@/components/ui/Progress";
import { gameTitleOf, listGuesses, listStudy, mastersInYourOpenings, worthStudying } from "@/server/master-games";
import { ROW_ACTION } from "@/components/ui/Text";

export const metadata: Metadata = { title: "Guess the move" };

const link = ROW_ACTION;

/** Your guess-the-move games and the study list: quick, from the app's own database. */
async function Yours() {
  await connection();
  const [guesses, study] = await Promise.all([listGuesses(10), listStudy()]);
  return (
    <div className="mt-6 grid gap-8 md:grid-cols-2">
      <section aria-labelledby="guess-heading">
        <h2 id="guess-heading" className="text-h3">
          Games you have played through
        </h2>
        {guesses.length === 0 ? (
          <p className="mt-2 text-small text-ink-soft">Pick a game below and play one side against the master&apos;s moves.</p>
        ) : (
          <ul className="mt-3 divide-y divide-line overflow-hidden rounded-panel border border-line bg-surface">
            {guesses.map((g) => (
              <li key={g.ref} className="flex flex-wrap items-center justify-between gap-x-3 px-4 py-2.5 text-small transition-colors hover:bg-surface-sunk">
                <Link href={`/games/guess?ref=${g.ref}&side=${g.side}`} className="min-w-0 flex-1 truncate font-semibold hover:text-brass-text">
                  {g.title}
                </Link>
                {!g.finished && <RowTag tone="plain">In progress</RowTag>}
                <ShareBar part={Math.round(g.points * 10) / 10} whole={g.asked} count tone="good" label={`${g.points.toFixed(1).replace(/\.0$/, "")} of ${g.asked} points${g.finished ? "" : ", in progress"}`} className="w-32 shrink-0" />
              </li>
            ))}
          </ul>
        )}
      </section>
      <section aria-labelledby="study-heading">
        <h2 id="study-heading" className="text-h3">
          To study
        </h2>
        {study.length === 0 ? (
          <p className="mt-2 text-small text-ink-soft">Games you mark &ldquo;Study later&rdquo; collect here.</p>
        ) : (
          <ul className="mt-3 divide-y divide-line overflow-hidden rounded-panel border border-line bg-surface">
            {study.map((s) => (
              <li key={`${s.dbId}-${s.gameId}`} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 px-4 py-2.5 text-small transition-colors hover:bg-surface-sunk">
                <span className="min-w-0 flex-1 truncate font-semibold">{s.title}</span>
                <span className="flex shrink-0 gap-3">
                  <Link href={`/games/guess?ref=${s.dbId}-${s.gameId}&side=white`} className={link}>
                    Guess as White
                  </Link>
                  <Link href={`/games/guess?ref=${s.dbId}-${s.gameId}&side=black`} className={link}>
                    as Black
                  </Link>
                  <Link href={`/analysis?ref=${s.dbId}-${s.gameId}`} className={link}>
                    Open
                  </Link>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

/** The first few games of an opening are shown; the rest open in place. */
const SHOWN = 6;

type MasterGame = Awaited<ReturnType<typeof mastersInYourOpenings>>["openings"][number]["games"][number];

function GameRow({ g, as }: { g: MasterGame; as: "white" | "black" }) {
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5 text-small transition-colors hover:bg-surface-sunk" title={`${g.result}, ${Math.ceil(g.plies / 2)} moves${g.event ? `, ${g.event}` : ""}`}>
      <span className="min-w-0 flex-1 truncate">
        <span className="font-medium text-ink">{gameTitleOf(g)}</span>
        <span className="tabular text-ink-soft">
          {" "}
          {g.whiteElo ?? "?"} v {g.blackElo ?? "?"}
        </span>
      </span>
      <span className="tabular w-14 shrink-0 text-right text-caption text-ink-soft" title="Worth studying: decisive, a playable length, a clear gap in strength">
        {"★".repeat(worthStudying(g))}
      </span>
      <span className="flex shrink-0 items-center gap-3.5">
        <Link href={`/games/guess?ref=${g.db}-${g.id}&side=${as}`} className={link}>
          Guess the move
        </Link>
        <Link href={`/analysis?ref=${g.db}-${g.id}`} className={link}>
          Open
        </Link>
      </span>
    </li>
  );
}

/** Masters beating club players in your openings: the engine searches your databases, so this streams in. */
async function Mismatches() {
  await connection();
  const r = await mastersInYourOpenings();
  if (!r.available && r.openings.length === 0) {
    return <p className="mt-2 text-small text-ink-soft">Add a reference database (Databases in the menu) to find master games in your openings.</p>;
  }
  return (
    <>
      {r.openings.map((o) => (
        // The opening's name is a heading, a size above the games under it and set apart from the group before.
        <section key={`${o.as}|${o.name}`} className="mt-9">
          <h3 className="flex flex-wrap items-baseline gap-x-2.5 text-h3">
            {o.name}
            <span className="text-small font-normal text-ink-soft">
              you play it as {o.as === "white" ? "White" : "Black"}, {o.games.length} {o.games.length === 1 ? "game" : "games"}
            </span>
          </h3>
          {o.games.length === 0 ? (
            <p className="mt-1 text-small text-ink-soft">No such games pass through the position your games reach.</p>
          ) : (
            <>
              <ul className="mt-3 divide-y divide-line overflow-hidden rounded-panel border border-line bg-surface">
                {o.games.slice(0, SHOWN).map((g) => (
                  <GameRow key={`${g.db}-${g.id}`} g={g} as={o.as} />
                ))}
              </ul>
              {o.games.length > SHOWN && (
                <Disclosure title={`Show all ${o.games.length} games`} variant="quiet" className="mt-2">
                  <ul className="mt-1 divide-y divide-line overflow-hidden rounded-panel border border-line bg-surface">
                    {o.games.slice(SHOWN).map((g) => (
                      <GameRow key={`${g.db}-${g.id}`} g={g} as={o.as} />
                    ))}
                  </ul>
                </Disclosure>
              )}
            </>
          )}
        </section>
      ))}
    </>
  );
}

export default function Page() {
  return (
    <div className="page page-std">
      <PageHeader
        title="Guess the move"
        meta="Play a master's moves in the openings you play, one at a time, and see how many you find. It shows how a strong player punishes the mistakes club players make."
        actions={
          <ButtonLink href="/games/databases" variant="secondary">
            Search your databases
          </ButtonLink>
        }
      />
      <Suspense fallback={<div className="skeleton mt-6 h-40 w-full" />}>
        <Yours />
      </Suspense>
      <section aria-labelledby="mismatch-heading" className="mt-10">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <h2 id="mismatch-heading" className="text-h2">
            Masters against club players, in your openings
          </h2>
          <Why label="Which games these are">
            How strong players punish the mistakes club players make in the openings you play. Play the winner&apos;s moves and see how many you find. They are decisive games of 20 to 50 moves through the position your games reach after four moves, where the winner is rated 2300 or more and at least 300 above the loser. The stars say how well a game suits study.
          </Why>
        </div>
        <Suspense fallback={<div className="skeleton mt-4 h-64 w-full" />}>
          <Mismatches />
        </Suspense>
      </section>
    </div>
  );
}
