import type { Metadata } from "next";
import { DrillSession } from "@/components/train/DrillSession";

export const metadata: Metadata = { title: "Punish their mistakes" };

/** Your opponents' mistakes from your own games, as positions to punish (PLAN-3 phase 22). */
export default function Page() {
  return <DrillSession deck="punish" />;
}
