import type { Metadata } from "next";
import { ReviewedGames } from "@/components/games/ReviewedGames";
import { BackLink } from "@/components/ui/BackLink";
import { PageHeader } from "@/components/ui/PageHeader";
import { SectionTabs } from "@/components/ui/SectionTabs";

export const metadata: Metadata = { title: "Reviewed games" };

/** The database the app keeps itself: other people's games that were given a review (PLAN-8, step 1). */
export default function Page() {
  return (
    <div className="page page-std">
      <PageHeader title="Databases" tabs={<SectionTabs of="/games/databases" />} />
      <BackLink href="/games/databases/mine" label="My databases" className="mt-6" />
      <h2 className="mt-1 text-h3">Reviewed games</h2>
      <p className="mt-1 max-w-[62ch] text-small text-ink-soft">Other people&apos;s games you asked for a review of. They are kept with their review and never counted in your own numbers.</p>
      <ReviewedGames />
    </div>
  );
}
