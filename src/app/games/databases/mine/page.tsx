import { SectionTabs } from "@/components/ui/SectionTabs";
import type { Metadata } from "next";
import { MyDatabases } from "@/components/games/MyDatabases";
import { PageHeader } from "@/components/ui/PageHeader";

export const metadata: Metadata = { title: "My databases" };

export default function Page() {
  return (
    <div className="page">
      <PageHeader title="Databases" tabs={<SectionTabs of="/games/databases" />} />
      <MyDatabases />
    </div>
  );
}
