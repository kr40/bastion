import { SectionTabs } from "@/components/ui/SectionTabs";
import type { Metadata } from "next";
import { PlayerExplorer } from "@/components/players/PlayerExplorer";
import { PageHeader } from "@/components/ui/PageHeader";

export const metadata: Metadata = { title: "Players" };

export default function PlayersPage() {
  return (
    <div className="page">
      <PageHeader title="Players" tabs={<SectionTabs of="/games/players" />} />
      <PlayerExplorer />
    </div>
  );
}
