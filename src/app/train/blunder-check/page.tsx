import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { BlunderCheck } from "@/components/train/BlunderCheck";
import { checkPositions } from "@/server/habits";

export const metadata: Metadata = { title: "Blunder check" };

async function Session() {
  await connection();
  return <BlunderCheck positions={await checkPositions(10)} />;
}

/** Checks and captures (PLAN-3 phase 30): find everything the other side can take, then every check, in positions from your games. */
export default function Page() {
  return (
    <Suspense fallback={<div className="skeleton mx-auto h-96 w-full max-w-[1100px]" />}>
      <Session />
    </Suspense>
  );
}
