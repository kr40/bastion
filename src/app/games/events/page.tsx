import type { Metadata } from "next";
import { EventsBrowser } from "@/components/games/EventsBrowser";
import { PageHeader } from "@/components/ui/PageHeader";

export const metadata: Metadata = { title: "Events" };

export default function EventsPage() {
  return (
    <div className="page page-std">
      <PageHeader title="Events" />
      <EventsBrowser />
    </div>
  );
}
