import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { BoardPageSkeleton } from "@/components/board/BoardPageSkeleton";
import { AnalysisPending } from "@/components/review/AnalysisPending";
import { FirstLook } from "@/components/review/FirstLook";
import { BackLink } from "@/components/ui/BackLink";
import { PageHeader } from "@/components/ui/PageHeader";
import { tuesdayGame } from "@/data/sample/games";
import { sideToMove } from "@/lib/chess/position";
import { getGame } from "@/server/games";
import { getFirstLook } from "@/server/habits";
import { vsTitle } from "@/lib/games/result";
import { reviewFromGame } from "@/server/review-data";

export function generateStaticParams() {
  return [{ id: tuesdayGame.id }];
}

export const metadata: Metadata = { title: "Your own look first" };

/** Your own look at a game before the engine's (PLAN-4 phase 39). */
async function Body({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[a-z]+-[A-Za-z0-9_-]{4,40}$/.test(id)) notFound();
  await connection();
  const game = await getGame(id);
  if (!game) notFound();
  const review = reviewFromGame(game);
  if (!review) return <AnalysisPending id={game.id} title={vsTitle(game.white, game.black)} status={game.analysisStatus} error={game.analysisError} />;
  if (!review.you) {
    return (
      <p className="mt-6 max-w-[60ch] text-body text-ink-soft">
        This works on games where Bastion knows which side you played. Set your usernames in Settings, or open the review instead.
      </p>
    );
  }
  const you = review.you;
  const plies = review.plies.map((p) => ({ san: p.san, uci: p.uci, fenBefore: p.fenBefore, mover: sideToMove(p.fenBefore), loss: p.loss }));
  // The engine's answers: the biggest swing by either side, and your own most costly move; neither counts under 10 points.
  let turn: number | null = null;
  let worst: number | null = null;
  plies.forEach((p, i) => {
    if (p.loss < 10) return;
    if (turn === null || p.loss > plies[turn].loss) turn = i;
    if (p.mover === you && (worst === null || p.loss > plies[worst].loss)) worst = i;
  });
  const start = game.startFen.split(" ");
  const offset = (Number(start[5] ?? 1) - 1) * 2 + (start[1] === "b" ? 1 : 0);
  return (
    <div className="mt-6">
      <FirstLook game={{ id: game.id, title: vsTitle(game.white, game.black), you, offset, startFen: game.startFen, finalFen: review.finalFen, plies, turn, worst, saved: await getFirstLook(game.id) }} />
    </div>
  );
}

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <div className="page page-std">
      <BackLink href="/games" label="Games" />
      <PageHeader title="Your own look first" meta="Say what you think happened before the engine tells you. Then compare." className="mt-2" />
      <Suspense fallback={<BoardPageSkeleton />}>
        <Body params={params} />
      </Suspense>
    </div>
  );
}
