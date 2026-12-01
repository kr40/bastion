import type { Metadata } from "next";
import { SpotMistake } from "@/components/train/SpotMistake";

export const metadata: Metadata = { title: "Spot the mistake" };

/** Five moves from one of your games, one of them a mistake (PLAN-4 phase 39). */
export default function Page() {
  return <SpotMistake />;
}
