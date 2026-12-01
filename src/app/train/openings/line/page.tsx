import { SectionTabs } from "@/components/ui/SectionTabs";
import type { Metadata } from "next";
import { Suspense } from "react";
import { BoardPageSkeleton } from "@/components/board/BoardPageSkeleton";
import { DrillSession } from "@/components/train/DrillSession";
import { LinePicker } from "@/components/train/LinePicker";
import { PageHeader } from "@/components/ui/PageHeader";

export const metadata: Metadata = { title: "Drill one line" };

type Search = Promise<Record<string, string | string[] | undefined>>;

/** ?side=white&line=e2e4,e7e5,… drills that line now, due or not; without it, choose a line. */
async function Body({ searchParams }: { searchParams: Search }) {
  const q = await searchParams;
  const side = q.side === "white" || q.side === "black" ? q.side : undefined;
  const line = typeof q.line === "string" && /^[a-h1-8qrbn,]+$/.test(q.line) ? q.line : undefined;
  if (side && line) return <DrillSession deck="opening" line={line} side={side} />;
  return (
    <div className="page page-read">
      <PageHeader title="Opening review" tabs={<SectionTabs of="/train/openings" />} />
      <p className="mt-3 text-small text-ink-soft">Every move of the line you choose, due or not, from the first move to the end of what you know.</p>
      <LinePicker />
    </div>
  );
}

export default function Page({ searchParams }: { searchParams: Search }) {
  return (
    <Suspense fallback={<BoardPageSkeleton />}>
      <Body searchParams={searchParams} />
    </Suspense>
  );
}
