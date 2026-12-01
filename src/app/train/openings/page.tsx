import type { Metadata } from "next";
import { Suspense } from "react";
import { BoardPageSkeleton } from "@/components/board/BoardPageSkeleton";
import { DrillSession } from "@/components/train/DrillSession";

export const metadata: Metadata = { title: "Opening review" };

type Search = Promise<Record<string, string | string[] | undefined>>;

/** ?line=e2e4,e7e5&side=white drills one line of your repertoire; ?timed=1 is a timed round. */
async function Drill({ searchParams }: { searchParams: Search }) {
  const q = await searchParams;
  const side = q.side === "white" || q.side === "black" ? q.side : undefined;
  const line = typeof q.line === "string" ? q.line : undefined;
  return <DrillSession deck="opening" line={side ? line : undefined} side={side} timed={q.timed === "1"} />;
}

export default function Page({ searchParams }: { searchParams: Search }) {
  return (
    <Suspense fallback={<BoardPageSkeleton title="Opening review" />}>
      <Drill searchParams={searchParams} />
    </Suspense>
  );
}
