import type { Metadata } from "next";
import { Suspense } from "react";
import { BoardPageSkeleton } from "@/components/board/BoardPageSkeleton";
import { PrepBoard } from "@/components/prep/PrepBoard";

export const metadata: Metadata = { title: "Prep board" };

export default function Page() {
  return (
    <Suspense fallback={<BoardPageSkeleton />}>
      <PrepBoard />
    </Suspense>
  );
}
