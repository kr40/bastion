import { SectionTabs } from "@/components/ui/SectionTabs";
import { Check, X } from "lucide-react";
import type { ReactNode } from "react";
import { BackLink } from "@/components/ui/BackLink";
import { PageHeader } from "@/components/ui/PageHeader";
import { Fact, Label } from "@/components/ui/Text";
import { Workspace } from "@/components/workspace/Workspace";

/**
 * The pieces every trainer shares, so that a drill, a puzzle and a lesson look like one app:
 *
 *   DrillFrame   the board on the left, the title and the count on the right, the prompt first
 *   PromptCard   what to do now, with its buttons (hint, show the answer, next) in the card. It is the only
 *                place this card is drawn: a test (task-card.test.ts) fails if a screen draws its own
 *   DrillPage    the same heading for a state with no board (nothing to practise yet, the score)
 *
 * The rule they keep: what you are asked to do, and the buttons that help, are the first thing under
 * the title, on every screen. Anything about where the position came from goes under the card.
 */
export function DrillFrame({
  title,
  meta,
  count,
  board,
  underBoard,
  back = { href: "/train/drills", label: "Drills" },
  children,
}: {
  title: string;
  /** One short line under the title. */
  meta?: ReactNode;
  /** "3 of 10", at the right of the title. */
  count?: ReactNode;
  board: ReactNode;
  underBoard?: ReactNode;
  back?: { href: string; label: string };
  children: ReactNode;
}) {
  return (
    <Workspace
      back={back}
      // One of the five drills: the others are a press away, above the title.
      eyebrow={back.href === "/train/drills" ? <SectionTabs of="/train/drills" fit others /> : undefined}
      title={title}
      // The count (the dots of a round, or the seconds left) has a line of its own under the title, the
      // same on every drill: beside the title it stayed there for a short name ("Calculation") and
      // dropped under a longer one ("Spot the mistake").
      meta={
        <>
          {count && <span className="tabular mb-1 flex min-h-5 items-center">{count}</span>}
          {meta}
        </>
      }
      board={board}
      underBoard={underBoard}
      live
    >
      {children}
    </Workspace>
  );
}

const TASK_BORDER = { good: "border-l-good", bad: "border-l-blunder", care: "border-l-inaccuracy" } as const;
export type TaskTone = keyof typeof TASK_BORDER;

/**
 * The shell of the card that says what to do now: the surface, and the coloured edge (brass while
 * asking; green, red or amber once answered). PromptCard is this shell with a title, a body and
 * buttons; a screen whose card has several states of its own draws the shell and puts a Fact in it.
 * Nothing else in the app draws this card (task-card.test.ts).
 */
export function TaskCard({
  tone,
  live = false,
  stacked = false,
  as: As = "div",
  labelledBy,
  className = "",
  children,
}: {
  tone?: TaskTone | null;
  /** Read out when it changes (the answer arriving). */
  live?: boolean;
  /** One of several cards in a column: keeps its distance from the one above. */
  stacked?: boolean;
  as?: "div" | "section";
  labelledBy?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <As aria-live={live ? "polite" : undefined} aria-labelledby={labelledBy} className={`rounded-panel border border-line border-l-[3px] ${tone ? TASK_BORDER[tone] : "border-l-brass"} bg-surface px-5 py-4 ${stacked ? "mt-4 first:mt-0" : ""} ${className}`}>
      {children}
    </As>
  );
}

export function PromptCard({
  title,
  tone,
  eyebrow,
  actions,
  children,
  stacked = false,
  live = false,
}: {
  /** What to do, or how it went: the one thing read first on a trainer (the Fact of PLAN-9). */
  title: ReactNode;
  /** Right or wrong, once answered; "care" for an answer that was shown rather than found. */
  tone?: TaskTone;
  /** A small line above the title: the count, or what kind of question it is. */
  eyebrow?: ReactNode;
  /** The buttons, in one row under the text. */
  actions?: ReactNode;
  /** What explains the task. A tip that can be skipped goes in a Hint; a move in a Move. */
  children?: ReactNode;
  /** One of several cards in a column: keeps its distance from the one above. */
  stacked?: boolean;
  /** Read out when it changes (the answer arriving). */
  live?: boolean;
}) {
  return (
    <TaskCard tone={tone} live={live} stacked={stacked}>
      {eyebrow && <Label as="p" className="mb-1">{eyebrow}</Label>}
      <Fact className="flex items-center gap-2">
        {tone === "good" && <Check aria-hidden className="size-5 shrink-0 text-good" strokeWidth={2.5} />}
        {tone === "bad" && <X aria-hidden className="size-5 shrink-0 text-blunder" strokeWidth={2.5} />}
        {title}
      </Fact>
      {children && <div className="mt-1.5 max-w-[56ch] text-body">{children}</div>}
      {actions && <div className="mt-4 flex flex-wrap items-center gap-2">{actions}</div>}
    </TaskCard>
  );
}

export function DrillPage({ title, meta, back = { href: "/train/drills", label: "Drills" }, children }: { title: string; meta?: ReactNode; back?: { href: string; label: string }; children: ReactNode }) {
  return (
    <div className="page page-std">
      <PageHeader back={<BackLink href={back.href} label={back.label} />} title={title} meta={meta} />
      <div className="mt-6">{children}</div>
    </div>
  );
}
