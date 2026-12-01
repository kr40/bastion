import { SectionTabs } from "@/components/ui/SectionTabs";
import { PageHeader } from "@/components/ui/PageHeader";
import type { Metadata } from "next";
import { NameTools } from "@/components/games/NameTools";

export const metadata: Metadata = { title: "Name tools" };

export default function NamesPage() {
  return (
    <div className="page">
      <PageHeader
        title="Databases"
        tabs={<SectionTabs of="/games/databases" />}
        meta="Spellings that are probably the same player, across all your reference databases."
      />
      <NameTools />
    </div>
  );
}
