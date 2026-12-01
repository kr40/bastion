import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { Board } from "@/components/board/Board";
import { BackLink } from "@/components/ui/BackLink";
import { MoveText } from "@/components/board/MoveText";
import { RunMove } from "@/components/board/RunMove";
import { AddToRepertoire } from "@/components/prep/AddToRepertoire";
import { CommonMistakeLine } from "@/components/prep/CommonMistakes";
import { ButtonLink } from "@/components/ui/Button";
import { KIND_LABEL } from "@/server/endgame-course";
import { keptEndings, keptMismatches } from "@/server/kept-search";
import { PrintButton } from "@/components/prep/PrintButton";
import { RichText } from "@/components/ui/RichText";
import { OPENINGS, openingBySlug } from "@/data/openings";
import { moveNumberLabel } from "@/lib/chess/analysis";
import { masterGameHref } from "@/lib/openings/master-game";
import { plural } from "@/lib/games/outcome";
import { buildSheet } from "@/server/sheet";
import { ROW_LINK, Num } from "@/components/ui/Text";

export function generateStaticParams() {
  return OPENINGS.map((o) => ({ slug: o.slug }));
}

// The tab names the opening, so that several sheets open at once can be told apart.
export async function generateMetadata({ params }: PageProps<"/learn/[slug]/sheet">): Promise<Metadata> {
  const { slug } = await params;
  const name = openingBySlug(slug)?.name;
  return { title: name ? `${name}: prep sheet` : "Prep sheet" };
}

function Line({ sans }: { sans: string[] }) {
  return (
    <span>
      {sans.map((s, i) => (
        <RunMove key={i} label={i % 2 === 0 && `${i / 2 + 1}.`} san={s} />
      ))}
    </span>
  );
}

async function Sheet({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const o = openingBySlug(slug);
  if (!o) notFound();
  await connection();
  const s = await buildSheet(o);
  const pct = (n: number) => `${Math.round(n * 100)}%`;
  const plyAfterTabiya = o.tabiya.length;

  return (
    <article className="mx-auto max-w-[900px] print:max-w-none">
      <div className="flex items-center justify-between print:hidden">
        <BackLink href={`/learn/${o.slug}`} label={o.name} />
        <PrintButton />
      </div>

      <header className="mt-4 border-b border-line pb-4">
        <p className="text-small text-ink-soft">Prep sheet, as {o.side === "white" ? "White" : "Black"}</p>
        <h1 className="text-[2.25rem] leading-[1.08] sm:text-h1">{o.name}</h1>
      </header>

      <div className="mt-6 grid gap-8 sm:grid-cols-[minmax(0,260px)_1fr]">
        <div>
          <Board fen={s.fen} orientation={o.side} arrows={o.arrows} sound={false} label={`${o.name} target position`} />
          <p className="mt-2 text-caption text-ink-soft">
            <Line sans={o.tabiya} />
          </p>
        </div>
        <div className="min-w-0">
          <h2 className="text-h3">The idea</h2>
          <p className="mt-1 text-body">
            <RichText text={o.idea} />
          </p>
          <h2 className="mt-5 text-h3">Main line</h2>
          <p className="mt-1 text-body leading-relaxed">
            <Line sans={s.mainLine} />
          </p>
        </div>
      </div>

      <section className="mt-8">
        <h2 className="text-h3">What they&apos;ll most likely play</h2>
        <p className="mt-1 text-small text-ink-soft">
          {s.replySource ? `After ${o.tabiya.at(-1)}, from ${s.replySource === "your level" ? "players at your level" : "master games"}.` : "Statistics unavailable right now."}
        </p>
        <table className="mt-3 w-full border-t border-line text-left text-body">
          <thead>
            <tr className="text-small text-ink-soft">
              <th className="py-2 font-semibold">Their move</th>
              <th className="py-2 font-semibold">How often</th>
              <th className="py-2 font-semibold">Your answer</th>
            </tr>
          </thead>
          <tbody>
            {s.replies.map((r) => (
              <tr key={r.san} className="border-t border-line">
                <td className="whitespace-nowrap py-2 font-semibold">
                  <span className="font-normal text-ink-faint">{moveNumberLabel(plyAfterTabiya)}</span>
                  <MoveText san={r.san} />
                </td>
                <td className="tabular py-2">{pct(r.share)}</td>
                <td className="py-2">
                  {r.answer ? (
                    <>
                      <span className="text-ink-faint">{moveNumberLabel(plyAfterTabiya + 1)}</span>
                      <MoveText san={r.answer} className="font-semibold" />
                      <span className="text-small text-ink-soft"> ({r.answerSource === "repertoire" ? "your repertoire" : "from the lesson"})</span>
                    </>
                  ) : (
                    <Link
                      href={`/learn/prep/board?side=${o.side}&fen=${encodeURIComponent(r.fenAfter)}`}
                      className="text-small font-semibold text-brass-text underline-offset-2 hover:underline print:no-underline print:text-ink-soft"
                    >
                      Not prepared yet
                    </Link>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {s.common.length > 0 && (
        <section className="mt-8">
          <h2 className="text-h3">Common mistakes in your lines</h2>
          <ul className="mt-2 border-t border-line text-small">
            {s.common.map((m) => (
              <li key={m.id} className="border-b border-line py-1.5">
                <CommonMistakeLine m={m} side={o.side} />
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="mt-8">
        <h2 className="text-h3">Your lines from here</h2>
        {s.yourLines.length === 0 ? (
          <p className="mt-1 text-small text-ink-soft">
            Your repertoire doesn&apos;t reach this position yet.{" "}
            <Link href={`/learn/repertoire?side=${o.side}`} className="font-semibold text-brass-text hover:underline print:no-underline">
              Build it on the Repertoire page
            </Link>
            .
          </p>
        ) : (
          <ul className="mt-2 border-t border-line text-body">
            {s.yourLines.map((l, i) => (
              <li key={i} className="border-b border-line py-1" style={{ paddingLeft: `${Math.min(l.depth, 8) * 0.9}rem` }}>
                <span className="text-ink-soft">
                  {l.after.map((m, k) => {
                    const ply = plyAfterTabiya + k;
                    return (
                      <RunMove key={k} label={(ply % 2 === 0 || k === 0) && moveNumberLabel(ply)} san={m} />
                    );
                  })}
                </span>
                <span className="whitespace-nowrap font-semibold">
                  {((plyAfterTabiya + l.after.length) % 2 === 0 || l.after.length === 0) && <span className="font-normal text-ink-faint">{moveNumberLabel(plyAfterTabiya + l.after.length)}</span>}
                  <MoveText san={l.san} />
                </span>
                {l.note && <span className="ml-2 text-small italic text-ink-soft">{l.note}</span>}
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="mt-8 grid gap-8 sm:grid-cols-2">
        <section>
          <h2 className="text-h3">{o.trap ? "The trap" : "Traps"}</h2>
          {o.trap ? (
            // A trap's own sheet: who springs it, the move that invites it, and what it wins.
            <dl className="mt-2 flex flex-col gap-2 text-body">
              <div>
                <dt className="text-small text-ink-soft">{o.trap.springs === o.side ? "You spring it" : "They spring it: you avoid it"}</dt>
                <dd>{o.trap.bait}</dd>
              </div>
              <div>
                <dt className="text-small text-ink-soft">What it wins</dt>
                <dd>{o.trap.punish}</dd>
              </div>
            </dl>
          ) : s.traps.length === 0 ? (
            <p className="mt-1 text-small text-ink-soft">No traps from the library start from this position.</p>
          ) : (
            <ul className="mt-2 flex flex-col gap-2">
              {s.traps.map((t) => (
                <li key={t.opening.slug} className="text-body">
                  <span className="font-semibold">{t.opening.name}</span>{" "}
                  <span className="text-small text-ink-soft">({t.role === "set" ? "one to set" : "one to avoid"})</span>
                  <span className="block text-small">{t.opening.trap?.punish}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section>
          <h2 className="text-h3">Your record</h2>
          {s.record.games === 0 ? (
            <p className="mt-1 text-small text-ink-soft">None of your imported games reached this position yet.</p>
          ) : (
            <p className="tabular mt-1 text-body">
              {plural(s.record.games, "game")}: {plural(s.record.wins, "win")}, {plural(s.record.draws, "draw")}, {plural(s.record.losses, "loss", "losses")}.
            </p>
          )}
          <h2 className="mt-5 text-h3">Model game</h2>
          {s.modelGame ? (
            <p className="mt-1 text-body">
              <Link href={masterGameHref(s.modelGame.id)} className="underline-offset-2 hover:underline print:no-underline">
                {s.modelGame.title}
                {s.modelGame.year ? `, ${s.modelGame.year}` : ""}
              </Link>
            </p>
          ) : (
            <p className="mt-1 text-small text-ink-soft">Unavailable right now.</p>
          )}
        </section>
      </div>

      {/* The rest of your course for this opening (PLAN-3 phase 27): endings, model games, and what to do next. */}
      <div className="mt-10 grid gap-8 sm:grid-cols-2 print:hidden">
        <section>
          <h2 className="text-h3">Where it leads</h2>
          <Suspense fallback={<div className="skeleton mt-2 h-20 w-full" />}>
            <Endings fen={s.fen} />
          </Suspense>
        </section>
        <section>
          <h2 className="text-h3">Masters against club players</h2>
          <Suspense fallback={<div className="skeleton mt-2 h-20 w-full" />}>
            <Masters fen={s.fen} side={o.side} />
          </Suspense>
        </section>
      </div>
      <section className="mt-8 print:hidden">
        <h2 className="text-h3">Next steps</h2>
        <div className="mt-2 flex flex-wrap gap-2">
          <ButtonLink href="/train/openings" variant="secondary">
            Drill it
          </ButtonLink>
          <ButtonLink href={`/train/practice?side=${o.side}&fen=${encodeURIComponent(s.fen)}`} variant="secondary">
            Play it out
          </ButtonLink>
          <AddToRepertoire slug={o.slug} sides={[o.side]} />
        </div>
      </section>
    </article>
  );
}

/** Which endgames strong games from this opening's position end in. */
async function Endings({ fen }: { fen: string }) {
  const r = await keptEndings(fen);
  if (!r) return <p className="mt-1 text-small text-ink-soft">Add a reference database to see which endings this opening leads to.</p>;
  if (r.endgames === 0) return <p className="mt-1 text-small text-ink-soft">No games in your databases from here end in an endgame.</p>;
  return (
    <>
      <p className="mt-1 text-body text-ink-soft">
        {r.kinds.slice(0, 4).map((k, i) => (
          <span key={k.kind}>
            {i > 0 ? ", " : ""}
            {KIND_LABEL[k.kind]} <Num>{Math.round((k.games / r.endgames) * 100)}%</Num>
          </span>
        ))}
        .
      </p>
      <p className="mt-1 text-small text-ink-soft">
        From <Num>{r.endgames.toLocaleString("en-GB")}</Num> endgames among the strongest <Num>{r.games.toLocaleString("en-GB")}</Num> games in your databases from this position.{" "}
        <Link href="/learn/endgames" className="font-semibold text-brass-text underline-offset-2 hover:underline">
          Endgames
        </Link>
      </p>
    </>
  );
}

/** Three games where a strong player beat a club player from this opening, playing your colour. */
async function Masters({ fen, side }: { fen: string; side: "white" | "black" }) {
  const r = await keptMismatches(fen);
  if (!r) return <p className="mt-1 text-small text-ink-soft">Add a reference database to find these.</p>;
  const won = r.games.filter((g) => (side === "white" ? g.result === "1-0" : g.result === "0-1")).slice(0, 3);
  if (won.length === 0) return <p className="mt-1 text-small text-ink-soft">None found from this position.</p>;
  return (
    <ul className="mt-1 text-small">
      {won.map((g) => (
        <li key={`${g.db}-${g.id}`} className="border-b border-line py-1.5">
          <span className="font-semibold">
            {g.white} vs {g.black}
          </span>
          <span className="text-ink-soft">
            {" "}
            {g.whiteElo ?? "?"} against {g.blackElo ?? "?"}, {g.result}
          </span>{" "}
          <Link href={`/games/guess?ref=${g.db}-${g.id}&side=${side}`} className={ROW_LINK}>
            Guess the move
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default function Page({ params }: PageProps<"/learn/[slug]/sheet">) {
  return (
    <Suspense fallback={<div className="skeleton mx-auto h-96 max-w-[900px]" />}>
      <Sheet params={params} />
    </Suspense>
  );
}
