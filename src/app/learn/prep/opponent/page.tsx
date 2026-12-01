import type { Metadata } from "next";
import { Suspense } from "react";
import { OpponentPrep } from "@/components/prep/OpponentPrep";
import { BackLink } from "@/components/ui/BackLink";
import { PageHeader } from "@/components/ui/PageHeader";

export const metadata: Metadata = { title: "Prepare for an opponent" };

export default function Page() {
  return (
    <div className="page page-std">
      <PageHeader
        back={<BackLink href="/learn/repertoire" label="Repertoire" />}
        title="Prepare for an opponent"
        meta="What they play, how it meets your repertoire, and where they score badly."
      />
      <Suspense fallback={<div className="skeleton mt-6 h-28 w-full" />}>
        <OpponentPrep />
      </Suspense>
    </div>
  );
}
