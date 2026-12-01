import { SectionTabs } from "@/components/ui/SectionTabs";
import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { BoardPageSkeleton } from "@/components/board/BoardPageSkeleton";
import { ReportView } from "@/components/games/ReportView";
import { ReportPicker } from "@/components/games/ReportPicker";
import { BackLink } from "@/components/ui/BackLink";
import { PageHeader } from "@/components/ui/PageHeader";
import { OPENINGS } from "@/data/openings";
import { START_FEN, replaySan, validateFen } from "@/lib/chess/position";
import { type OpeningReport, openingReport } from "@/server/refdb";

export const metadata: Metadata = { title: "Opening report" };

type Search = Promise<Record<string, string | string[] | undefined>>;

async function Report({ searchParams }: { searchParams: Search }) {
  await connection();
  const fen = (await searchParams).fen;
  const valid = typeof fen === "string" ? validateFen(fen) : null;
  if (!valid || "error" in valid) {
    const openings = OPENINGS.filter((o) => o.category !== "trap").map((o) => ({
      name: o.name,
      moves: o.tabiya.map((m, i) => (i % 2 === 0 ? `${i / 2 + 1}.${m}` : m)).join(" "),
      fen: replaySan(START_FEN, o.tabiya).at(-1)!.fen,
    }));
    return (
      <div className="page">
        <PageHeader
          title="Databases"
          tabs={<SectionTabs of="/games/databases" />}
          meta="What has been played from a position in your reference databases: moves, results, ratings, the main lines and the strongest games."
        />
        <ReportPicker openings={openings} />
      </div>
    );
  }
  let report: OpeningReport | null = null;
  let problem: string | null = null;
  try {
    report = await openingReport(valid.fen);
  } catch (e) {
    problem = (e as Error).message;
  }
  if (!report)
    return (
      <div className="page page-read">
        <PageHeader back={<BackLink href="/games/databases" label="Databases" />} title="Opening report" />
        <p className="mt-4 text-small text-blunder">{problem ?? "Couldn't build the opening report for this position."}</p>
      </div>
    );
  const parts = valid.fen.split(" ");
  const ply = (Math.max(1, Number(parts[5]) || 1) - 1) * 2 + (parts[1] === "b" ? 1 : 0);
  return <ReportView fen={valid.fen} report={report} ply={ply} />;
}

export default function ReportPage({ searchParams }: { searchParams: Search }) {
  return (
    <Suspense fallback={<BoardPageSkeleton />}>
      <Report searchParams={searchParams} />
    </Suspense>
  );
}
