"use client";

import { Check, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Board } from "@/components/board/Board";
import { BoardPageSkeleton } from "@/components/board/BoardPageSkeleton";
import { Button, ButtonLink } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Workspace } from "@/components/workspace/Workspace";
import { DrillPage, PromptCard } from "./DrillFrame";
import { describeInterval } from "@/lib/training/format";
import type { DeckCounts, DrillCard } from "@/server/training";

/**
 * Key positions (PLAN-3 phases 24 and 25): a position and a question about
 * it, answered by choosing. Same schedule as the other decks: a wrong answer
 * comes back soon, a right one later.
 */
export function ConceptDrill() {
  const [cards, setCards] = useState<DrillCard[] | null>(null);
  const [counts, setCounts] = useState<DeckCounts | null>(null);
  const [i, setI] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [again, setAgain] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const started = useRef(0);

  const load = useCallback(() => {
    fetch("/api/train/session?deck=concept")
      .then((r) => r.json() as Promise<{ cards: DrillCard[]; counts: DeckCounts }>)
      .then((s) => {
        setCards(s.cards);
        setCounts(s.counts);
        setI(0);
        setPicked(null);
        started.current = performance.now();
      }, () => setError(true));
  }, []);
  useEffect(() => {
    let live = true;
    fetch("/api/train/session?deck=concept")
      .then((r) => r.json() as Promise<{ cards: DrillCard[]; counts: DeckCounts }>)
      .then((s) => {
        if (!live) return;
        setCards(s.cards);
        setCounts(s.counts);
        started.current = performance.now();
      }, () => live && setError(true));
    return () => {
      live = false;
    };
  }, []);

  const choose = useCallback(
    async (card: DrillCard, key: string) => {
      if (picked) return;
      setPicked(key);
      const tookMs = performance.now() - started.current;
      const res = await fetch("/api/train/answer", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id: card.id, correct: key === card.uci, usedHint: false, shown: false, tookMs }),
      })
        .then((r) => r.json() as Promise<{ due?: string }>)
        .catch(() => null);
      setAgain(res?.due ? describeInterval(new Date(), new Date(res.due)) : null);
    },
    [picked],
  );
  const next = useCallback(() => {
    if (!cards || i + 1 >= cards.length) return load();
    setI(i + 1);
    setPicked(null);
    setAgain(null);
    started.current = performance.now();
  }, [cards, i, load]);

  if (error)
    return (
      <DrillPage title="Key positions" back={{ href: "/learn/endgames", label: "Endgames" }}>
        <EmptyState title="Couldn't load your cards" body="Check that the app's server is running, then try again." />
      </DrillPage>
    );
  if (!cards) return <BoardPageSkeleton />;
  const card = cards[i];
  if (!card) {
    return (
      <DrillPage title="Key positions" back={{ href: "/learn/endgames", label: "Endgames" }}>
        <EmptyState
          title={counts && counts.total > 0 ? "All caught up" : "No key positions yet"}
          body={
            counts && counts.total > 0
              ? `Your ${counts.total} key positions come back when they're due.`
              : "Finish an exercise in the endgame course and its key position comes here to be remembered."
          }
          action={
            <ButtonLink href="/learn/endgames" variant="primary">
              Go to the endgame course
            </ButtonLink>
          }
        />
      </DrillPage>
    );
  }

  const right = picked !== null && picked === card.uci;

  return (
    <Workspace
      back={{ href: "/learn/endgames", label: "Endgames" }}
      title="Key positions"
      actions={
        <span className="tabular text-small text-ink-soft">
          {i + 1} of {cards.length}
        </span>
      }
      board={<Board fen={card.fen} orientation={card.side} interactive={false} label={card.note?.title ?? "Key position"} />}
    >
      <PromptCard
        eyebrow={card.note?.gameTitle}
        tone={picked === null ? undefined : right ? "good" : "bad"}
        title={picked === null ? (card.note?.title ?? "What is the result?") : right ? "Right" : `It's: ${card.san}`}
        actions={
          <>
            {(card.note?.choices ?? []).map((c) => (
              <Button
                key={c.key}
                variant={picked === null ? "secondary" : c.key === card.uci ? "primary" : "quiet"}
                disabled={picked !== null}
                onClick={() => void choose(card, c.key)}
                icon={picked !== null && c.key === card.uci ? <Check aria-hidden className="size-4" /> : picked === c.key ? <X aria-hidden className="size-4" /> : undefined}
              >
                {c.label}
              </Button>
            ))}
            {picked !== null && (
              <Button variant="primary" onClick={next}>
                Next
              </Button>
            )}
          </>
        }
      >
        {picked !== null && (
          <div aria-live="polite">
            {card.note?.title && <p className="font-semibold">{card.note.title}</p>}
            {card.note?.explain && <p className="mt-1">{card.note.explain}</p>}
            {again && <p className="mt-1 text-small text-ink-soft">You&apos;ll see this again {again}.</p>}
          </div>
        )}
      </PromptCard>
    </Workspace>
  );
}
