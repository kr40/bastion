import type { Metadata } from "next";
import { Suspense } from "react";
import { RepertoireView } from "@/components/prep/RepertoireView";
import { PageHeader } from "@/components/ui/PageHeader";

export const metadata: Metadata = { title: "Repertoire" };

export default function RepertoirePage() {
  return (
    <div className="page page-std">
      <PageHeader title="Repertoire" />
      <Suspense fallback={<div className="skeleton mt-6 h-96 w-full" />}>
        <RepertoireView />
      </Suspense>
    </div>
  );
}
