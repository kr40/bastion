import { SectionTabs } from "@/components/ui/SectionTabs";
import type { Metadata } from "next";
import { Suspense } from "react";
import { CompareView } from "@/components/players/CompareView";
import { PageHeader } from "@/components/ui/PageHeader";

export const metadata: Metadata = { title: "Compare players" };

type Search = Promise<Record<string, string | string[] | undefined>>;

async function Compare({ searchParams }: { searchParams: Search }) {
  const q = await searchParams;
  const a = typeof q.a === "string" ? q.a : "";
  const b = typeof q.b === "string" ? q.b : "";
  return (
    <>
      <PageHeader title="Players" tabs={<SectionTabs of="/games/players" />} />
      <CompareView key={`${a}|${b}`} a={a} b={b} />
    </>
  );
}

export default function ComparePage({ searchParams }: { searchParams: Search }) {
  return (
    <div className="page">
      <Suspense fallback={<div className="skeleton h-64 w-full" />}>
        <Compare searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
