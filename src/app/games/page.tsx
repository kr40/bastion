import type { Metadata } from "next";
import { GamesView } from "@/components/games/GamesView";

export const metadata: Metadata = { title: "Games" };

export default function GamesPage() {
  return (
    <div className="page">
      <GamesView />
    </div>
  );
}
