import type { Metadata } from "next";
import { PlayerView } from "@/components/players/PlayerView";
import { PageHeader } from "@/components/ui/PageHeader";
import { SectionTabs } from "@/components/ui/SectionTabs";

export const metadata: Metadata = { title: "Your page" };

export default function MyPage() {
  return (
    <div className="page">
      <PageHeader title="Players" tabs={<SectionTabs of="/games/players" />} />
      <PlayerView name="You" me />
    </div>
  );
}
