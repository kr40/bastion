import type { Metadata } from "next";
import { Calculation } from "@/components/train/Calculation";

export const metadata: Metadata = { title: "Calculation" };

/** Follow the line in your head (PLAN-3 phase 30). */
export default function Page() {
  return <Calculation />;
}
