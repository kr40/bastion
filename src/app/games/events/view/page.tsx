import type { Metadata } from "next";
import { Suspense } from "react";
import { EventView } from "@/components/games/EventView";

export const metadata: Metadata = { title: "Event" };

export default function EventPage() {
  return (
    <div className="page page-std">
      <Suspense fallback={<div className="skeleton h-72 w-full" />}>
        <EventView />
      </Suspense>
    </div>
  );
}
