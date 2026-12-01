import { SectionTabs } from "@/components/ui/SectionTabs";
import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/PageHeader";
import { DatabasesView } from "@/components/games/DatabasesView";

export const metadata: Metadata = { title: "Databases" };

export default function DatabasesPage() {
  return (
    <div className="page">
      <PageHeader title="Databases" tabs={<SectionTabs of="/games/databases" />} />
      <DatabasesView />
    </div>
  );
}
