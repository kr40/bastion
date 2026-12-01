import type { Metadata } from "next";
import { TwoMoves } from "@/components/train/TwoMoves";

export const metadata: Metadata = { title: "Which move is better" };

/** A position from one of your games and two moves to choose between (PLAN-4 phase 39). */
export default function Page() {
  return <TwoMoves />;
}
