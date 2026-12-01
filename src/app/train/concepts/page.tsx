import type { Metadata } from "next";
import { ConceptDrill } from "@/components/train/ConceptDrill";

export const metadata: Metadata = { title: "Key positions" };

/** Key positions to remember, as cards (PLAN-3 phases 24 and 25). */
export default function Page() {
  return <ConceptDrill />;
}
