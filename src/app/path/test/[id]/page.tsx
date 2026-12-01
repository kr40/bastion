import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { TakeTest } from "@/components/path/TakeTest";
import { BackLink } from "@/components/ui/BackLink";
import { LEVELS, testById } from "@/data/path";
import { checkPositions } from "@/server/habits";
import { repertoireLines } from "@/server/path";

export const metadata: Metadata = { title: "Skill test" };

export function generateStaticParams() {
  return LEVELS.flatMap((l) => l.tests).filter((t) => ["mate", "safety", "repertoire"].includes(t.kind)).map((t) => ({ id: t.id }));
}

async function Test({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const test = testById(id);
  if (!test || !["mate", "safety", "repertoire"].includes(test.kind)) notFound();
  await connection();
  const level = LEVELS.find((l) => l.tests.some((t) => t.id === id))!;
  const positions = test.kind === "safety" ? await checkPositions(20) : [];
  const lines = test.kind === "repertoire" ? await repertoireLines() : [];
  return (
    <>
      <p className="text-small text-ink-soft">
        Road to 2000, milestone {LEVELS.indexOf(level) + 1}: {level.from} to {level.to}
      </p>
      <h1 className="mt-1 text-[1.75rem] leading-[1.15] sm:text-h2">{test.title}</h1>
      <p className="mt-1 max-w-[70ch] text-body text-ink-soft">{test.detail} Take it as often as you like; a pass stays a pass.</p>
      <div className="mt-6">
        <TakeTest test={test} positions={positions} lines={lines} />
      </div>
    </>
  );
}

/** A skill test that ends a level (PLAN-3 phase 31). */
export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <div className="page page-std">
      <BackLink href="/path" label="Road to 2000" />
      <div className="mt-2">
        <Suspense fallback={<div className="skeleton h-96 w-full max-w-[560px]" />}>
          <Test params={params} />
        </Suspense>
      </div>
    </div>
  );
}
