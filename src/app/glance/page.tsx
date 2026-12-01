import type { Metadata } from "next";
import { GlanceView } from "@/components/prep/GlanceView";

export const metadata: Metadata = { title: "Second screen" };

export default function GlancePage() {
  return <GlanceView />;
}
