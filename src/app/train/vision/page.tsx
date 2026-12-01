import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { BoardVision } from "@/components/train/BoardVision";
import { getDrills } from "@/server/habits";

export const metadata: Metadata = { title: "Board vision" };

async function Drill() {
  await connection();
  return <BoardVision bests={(await getDrills()).coords} />;
}

/** Board vision (PLAN-3 phase 30): coordinates, from either side, against the clock. */
export default function Page() {
  return (
    <Suspense fallback={<div className="skeleton mx-auto aspect-square w-full max-w-[520px]" />}>
      <Drill />
    </Suspense>
  );
}
