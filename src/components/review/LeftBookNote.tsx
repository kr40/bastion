import { BookOpen } from "lucide-react";
import { TaskCard } from "@/components/train/DrillFrame";
import { Move } from "@/components/ui/Text";
import { ButtonLink } from "@/components/ui/Button";
import { moveNumberLabel } from "@/lib/chess/analysis";
import type { Color } from "@/lib/chess/types";
import type { LeftBook } from "@/server/repertoire";

/** Where the game left your prepared lines, with a link to prepare that spot. The same note in a review and on the analysis board. */
export function LeftBookNote({ lb, you, plyOffset }: { lb: LeftBook; you: Color; plyOffset: number }) {
  const href = `/learn/prep/board?side=${you}&fen=${encodeURIComponent(lb.fen)}`;
  return (
    <TaskCard className="mt-5 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
      <p className="max-w-[52ch] text-body">
        <BookOpen aria-hidden className="mr-2 inline size-4 -translate-y-px text-brass-text" />
        {lb.who === "you" ? (
          <>
            You left your prep with <Move san={lb.played} number={moveNumberLabel(lb.ply + plyOffset)} />. Your repertoire plays <Move san={lb.expected ?? ""} /> here.
          </>
        ) : (
          <>
            Your opponent left your prep with <Move san={lb.played} number={moveNumberLabel(lb.ply + plyOffset)} />. You haven&apos;t prepared an answer to it yet.
          </>
        )}
      </p>
      <ButtonLink href={href} variant="secondary">
        {lb.who === "you" ? "Review this line" : "Prepare an answer"}
      </ButtonLink>
    </TaskCard>
  );
}
