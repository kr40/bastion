import { SectionTabs } from "@/components/ui/SectionTabs";
import { PageHeader } from "@/components/ui/PageHeader";
import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { EcoTable } from "@/components/games/EcoTable";
import { ecoTable } from "@/server/eco";

export const metadata: Metadata = { title: "Opening codes" };

const fmt = new Intl.NumberFormat("en-GB");

async function Table() {
  await connection();
  const rows = await ecoTable().catch(() => null);
  if (!rows) return <p className="mt-6 text-body text-blunder">The database engine isn&apos;t running, so the counts can&apos;t be read.</p>;
  if (rows.length === 0) return <p className="mt-6 text-body text-ink-soft">No games with ECO codes yet. Import a database first.</p>;
  const total = rows.reduce((n, r) => n + r.games, 0);
  return (
    <>
      <p className="mt-6 text-small text-ink-soft">
        {fmt.format(total)} games with an ECO code. Open a group, then a code&apos;s games or the opening report for its position.
      </p>
      <EcoTable rows={rows} />
    </>
  );
}

export default function EcoPage() {
  return (
    <div className="page">
      <PageHeader title="Databases" tabs={<SectionTabs of="/games/databases" />} />
      <Suspense fallback={<div className="skeleton mt-6 h-96 w-full" />}>
        <Table />
      </Suspense>
    </div>
  );
}
