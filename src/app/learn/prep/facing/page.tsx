import { SectionTabs } from "@/components/ui/SectionTabs";
import { PageHeader } from "@/components/ui/PageHeader";
import { FacingList } from "@/components/prep/FacingList";
import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { EmptyState } from "@/components/ui/EmptyState";
import { ButtonLink } from "@/components/ui/Button";
import { lessonForOpening } from "@/server/opening-history";
import { openingsYouFace } from "@/server/prep";

export const metadata: Metadata = { title: "Openings you face" };

async function List() {
  await connection();
  const list = await openingsYouFace();
  if (list.length === 0) {
    return (
      <div className="mt-8">
        <EmptyState
          title="No games to learn from yet"
          body="Import your games and this page shows the openings you meet most often, and how you do against them."
          action={
            <ButtonLink href="/games" variant="primary">
              Import my games
            </ButtonLink>
          }
        />
      </div>
    );
  }
  const rows = list.map((f) => ({
    name: f.name,
    as: f.as,
    games: f.games,
    score: f.score,
    fen: f.fen,
    lesson: lessonForOpening(f.as, f.name, f.fen),
  }));
  return <FacingList rows={rows} />;
}

export default function Page() {
  return (
    <div className="page page-std">
      <PageHeader
        title="My openings"
        tabs={<SectionTabs of="/games/openings" />}
        meta="The openings in your games, with the ones costing you the most points below 50% first."
      />
      <Suspense fallback={<div className="skeleton mt-6 h-64 w-full" />}>
        <List />
      </Suspense>
    </div>
  );
}
