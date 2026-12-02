"use client";

import { ArrowRight, Check, Swords } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ButtonLink } from "@/components/ui/Button";
import { ProgressDots } from "@/components/ui/Progress";
import type { Budget, TodayStep } from "@/server/today";
import { BudgetPicker } from "./BudgetPicker";

export interface QueueData {
  budget: Budget;
  steps: TodayStep[];
  minutes: number;
  next: TodayStep | null;
}

/**
 * Today's training queue with the 15 / 30 / 45 min picker. Changing the time
 * saves the preference and applies the newly fitted queue directly from the
 * response (cancelling any superseded request), so rapid clicks never lag behind.
 */
export function TrainingQueue({ initial }: { initial: QueueData }) {
  const [override, setOverride] = useState<{ base: QueueData; queue: QueueData; chosen: Budget } | null>(null);
  const [updating, setUpdating] = useState(false);
  const seqRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  const active = override?.base === initial ? override : null;
  const queue = active?.queue ?? initial;
  const chosen = active?.chosen ?? initial.budget;

  useEffect(() => () => abortRef.current?.abort(), []);

  const selectBudget = async (m: Budget) => {
    if (m === chosen) return;
    setOverride({ base: initial, queue, chosen: m });
    setUpdating(true);
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    const seq = ++seqRef.current;
    try {
      const res = await fetch("/api/today", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ budget: m }),
        signal: ctrl.signal,
      });
      if (seq !== seqRef.current) return;
      if (!res.ok) {
        setOverride({ base: initial, queue, chosen: queue.budget });
        return;
      }
      const data = (await res.json()) as { queue?: QueueData };
      if (seq === seqRef.current && data.queue) setOverride({ base: initial, queue: data.queue, chosen: m });
    } catch (e) {
      if ((e as Error).name !== "AbortError" && seq === seqRef.current) {
        setOverride({ base: initial, queue, chosen: queue.budget });
      }
    } finally {
      if (seq === seqRef.current) setUpdating(false);
    }
  };

  const left = queue.steps.filter((s) => !s.done);
  const nextKind = queue.next?.kind ?? null;

  return (
    <section aria-labelledby="queue-heading" className="rounded-2xl border border-line bg-surface p-4 sm:rounded-none sm:border-0 sm:bg-transparent sm:p-0">
      <div className="flex flex-col gap-2.5 border-b border-line-strong pb-3 sm:flex-row sm:flex-wrap sm:items-baseline sm:justify-between sm:gap-x-3 sm:gap-y-1 sm:pb-2">
        <div className="flex items-center justify-between gap-3 sm:contents">
          <h2 id="queue-heading" className="whitespace-nowrap text-h3">
            Training queue
          </h2>
          <p className="tabular flex items-center gap-2 whitespace-nowrap text-small text-ink-soft sm:hidden">
            <ProgressDots
              done={queue.steps.length - left.length}
              total={queue.steps.length}
              label={left.length === 0 ? "All done for today" : `${left.length} of ${queue.steps.length} still to do, about ${queue.minutes} minutes`}
            />
            {left.length === 0 ? "Done" : `${queue.minutes} min`}
          </p>
        </div>
        <div className="sm:hidden">
          <BudgetPicker value={chosen} onSelect={selectBudget} fullWidth />
        </div>
        <div className="hidden flex-wrap items-center justify-end gap-x-3 gap-y-1 sm:flex">
          <p className="tabular flex items-center gap-2 whitespace-nowrap text-small text-ink-soft">
            <ProgressDots
              done={queue.steps.length - left.length}
              total={queue.steps.length}
              label={left.length === 0 ? "All done for today" : `${left.length} of ${queue.steps.length} still to do, about ${queue.minutes} minutes`}
            />
            {left.length === 0 ? "Done" : `${queue.minutes} min`}
          </p>
          <BudgetPicker value={chosen} onSelect={selectBudget} />
        </div>
      </div>
      <p role="status" className={`hidden border-b border-line py-1.5 text-caption text-ink-soft transition-opacity sm:block ${updating ? "opacity-60" : ""}`}>
        {left.length === 0
          ? "Today's queue is done. Tomorrow's is fitted to this time."
          : queue.minutes < queue.budget - 3
            ? `Everything due today takes about ${queue.minutes} min, less than your ${queue.budget}: there is nothing more to add.`
            : `Fitted to your ${queue.budget} minutes: ${left.length === 1 ? "one step" : `${left.length} steps`}, about ${queue.minutes} min.`}
      </p>
      <ol className={updating ? "opacity-75 transition-opacity" : "transition-opacity"}>
        {queue.steps.map((step) => (
          <li key={step.kind} className="border-b border-line last:border-b-0 sm:last:border-b">
            <Link href={step.href} title={step.detail} className="m3-press group flex min-h-[56px] items-center gap-3.5 rounded-xl px-1.5 py-3 transition-colors hover:bg-surface-sunk sm:min-h-0 sm:gap-4 sm:rounded-control">
              <span
                aria-hidden
                className={`grid size-8 shrink-0 place-items-center rounded-full sm:size-7 ${step.done ? "bg-good-wash text-good" : step.kind === nextKind ? "bg-brass text-brass-ink" : "border border-line-strong text-ink-soft"}`}
              >
                {step.done ? <Check className="size-4" strokeWidth={3} /> : <ArrowRight className="size-3.5" />}
              </span>
              <span className="min-w-0 flex-1">
                <span className={`block text-body ${step.done ? "text-ink-soft" : "font-semibold"}`}>
                  {step.title}
                  <span className="sr-only">. {step.done ? "Done for today" : step.detail}</span>
                </span>
                {!step.done && step.what && <span className="block truncate text-small text-ink-soft">{step.what}</span>}
              </span>
              {!step.done && step.progress && step.progress.total > 0 && (
                <span aria-hidden className="inline-flex shrink-0">
                  <ProgressDots
                    done={step.progress.done}
                    total={step.progress.total}
                    current={step.progress.done}
                    label={`${step.progress.total - step.progress.done} to go`}
                    className={step.progress.total > 10 ? "w-20" : ""}
                  />
                </span>
              )}
              {!step.done && <span className="tabular w-12 shrink-0 text-right text-small text-ink-soft">{step.minutes} min</span>}
            </Link>
          </li>
        ))}
      </ol>
      <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        {queue.next && (
          <ButtonLink href={queue.next.href} variant="primary" className="h-11 w-full justify-center rounded-full sm:h-10 sm:w-auto sm:rounded-control">
            {queue.steps.every((s) => !s.done) ? "Start training" : "Next in the queue"}
          </ButtonLink>
        )}
        <ButtonLink href="/train/practice" variant="secondary" icon={<Swords aria-hidden className="size-4" />} className="h-11 w-full justify-center rounded-full sm:h-10 sm:w-auto sm:rounded-control">
          Practice game
        </ButtonLink>
      </div>
    </section>
  );
}
