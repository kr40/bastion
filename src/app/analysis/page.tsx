import type { Metadata } from "next";
import { Suspense } from "react";
import { AnalysisRoute } from "@/components/analysis/AnalysisRoute";
import { BoardPageSkeleton } from "@/components/board/BoardPageSkeleton";

export const metadata: Metadata = { title: "Analysis board" };

export default function AnalysisPage() {
  // Suspense: the board reads ?fen= from the URL.
  return (
    <Suspense fallback={<BoardPageSkeleton title="Analysis board" />}>
      <AnalysisRoute />
    </Suspense>
  );
}
