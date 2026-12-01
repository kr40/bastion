import type { Metadata } from "next";
import { DrillSession } from "@/components/train/DrillSession";

export const metadata: Metadata = { title: "Timed round" };

/** Today's opening cards against the clock: ten seconds a move, then the answer is shown. */
export default function Page() {
  return <DrillSession deck="opening" timed />;
}
