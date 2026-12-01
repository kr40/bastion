import type { Metadata } from "next";
import { Suspense } from "react";
import { BoardPageSkeleton } from "@/components/board/BoardPageSkeleton";
import { DrillSession } from "@/components/train/DrillSession";

export const metadata: Metadata = { title: "Your mistakes" };

export default function Page() {
  return (
    <Suspense fallback={<BoardPageSkeleton title="Your mistakes" />}>
      <DrillSession deck="mistake" />
    </Suspense>
  );
}
