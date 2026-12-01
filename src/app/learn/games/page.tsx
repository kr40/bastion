import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { ListRow, ListRows, ListSection, ListTop } from "@/components/ui/LessonList";
import { PageHeader } from "@/components/ui/PageHeader";
import { FAMOUS_GAMES, GAME_ERAS } from "@/data/famous-games";
import { getProgress } from "@/server/lessons";

export const metadata: Metadata = { title: "Famous games" };

/** The famous games, oldest first, in the periods they belong to, with the ones already read marked. */
async function Games() {
  await connection();
  const done = new Set((await getProgress().catch(() => ({}) as Record<string, string[]>))["famous-games"] ?? []);
  const byYear = [...FAMOUS_GAMES].sort((a, b) => a.year - b.year);
  const next = byYear.find((g) => !done.has(g.id));
  return (
    <>
      <ListTop next={next ? { href: `/learn/games/${next.id}`, label: `Next: ${next.title}`, title: next.blurb } : null} done={done.size} total={FAMOUS_GAMES.length} />
      {GAME_ERAS.map((era) => {
        const games = byYear.filter((g) => g.year >= era.from && g.year <= era.to);
        if (games.length === 0) return null;
        return (
          <ListSection key={era.id} id={`games-${era.id}`} title={era.label} done={games.filter((g) => done.has(g.id)).length} total={games.length} className="mt-8">
            <ListRows>
              {games.map((g) => (
                <ListRow
                  key={g.id}
                  href={`/learn/games/${g.id}`}
                  state={done.has(g.id) ? "done" : "new"}
                  title={g.title}
                  meta={`${g.year}`}
                  // About a third of a minute a move, read with its note.
                  minutes={Math.max(3, Math.round(g.moves.length / 6))}
                  about={`${g.white} against ${g.black}, ${g.place} ${g.year}. ${g.blurb}`}
                />
              ))}
            </ListRows>
          </ListSection>
        );
      })}
    </>
  );
}

export default function Page() {
  return (
    <div className="page page-read">
      <PageHeader title="Famous games" meta="Played through move by move, with every move explained and a little of the history of each." />
      <Suspense fallback={<div className="skeleton mt-6 h-64 w-full" />}>
        <Games />
      </Suspense>
    </div>
  );
}
