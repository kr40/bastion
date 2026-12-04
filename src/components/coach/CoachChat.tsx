"use client";

import { ArrowUp, BookmarkPlus, Check, Square } from "lucide-react";
import Link from "next/link";
import { Fragment, type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { Board } from "@/components/board/Board";
import { Button } from "@/components/ui/Button";
import { coachBlocks } from "@/lib/coach/text";
import type { CoachBoard, CoachEvent, CoachMessage, CoachProposal, ScreenContext } from "@/lib/coach/types";

/** A readable name for a bare in-app path: "/learn/caro-kann" becomes "the Caro-Kann lesson". */
function linkLabel(path: string): string {
  const parts = path.split("?")[0].split("/").filter(Boolean);
  const slug = parts[1];
  if (parts[0] === "learn" && slug && slug !== "prep") {
    const name = slug
      .split("-")
      .map((w) => (w === "queens" || w === "kings" ? `${w[0].toUpperCase()}${w.slice(1, -1)}'s` : w[0].toUpperCase() + w.slice(1)))
      .join(" ");
    return `the ${name} lesson`;
  }
  return path;
}

/** Renders `code` spans cleanly inside a bold or plain run without showing literal backticks. */
function renderCode(text: string, prefix: string): ReactNode[] {
  const parts: ReactNode[] = [];
  const re = /`([^`]+)`/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    parts.push(
      <code key={`${prefix}-${m.index}`} className="chess-mono rounded bg-surface-sunk px-1 py-0.5 text-[0.92em]">
        {m[1]}
      </code>,
    );
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

/** **bold**, `code`, and [text](/in-app-link) inside a line. */
function inline(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  // **bold** (including **`code`**), `code`, [text](/path), or a bare in-app path like /learn/caro-kann.
  const re = /\*\*([^*]+)\*\*|`([^`]+)`|\[([^\]]+)\]\((\/[^)\s]*)\)|(?<![\w/])(\/(?:learn|train|games|analysis|coach|settings)(?:\/[\w-]+)*(?:\?[\w=&%.-]+)?)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    if (m[1]) out.push(<strong key={m.index}>{renderCode(m[1], `b${m.index}`)}</strong>);
    else if (m[2])
      out.push(
        <code key={m.index} className="chess-mono rounded bg-surface-sunk px-1 py-0.5 text-[0.92em]">
          {m[2]}
        </code>,
      );
    else if (m[5])
      out.push(
        <Link key={m.index} href={m[5]} className="font-semibold text-brass-text underline-offset-2 hover:underline">
          {linkLabel(m[5])}
        </Link>,
      );
    else
      out.push(
        <Link key={m.index} href={m[4]} className="font-semibold text-brass-text underline-offset-2 hover:underline">
          {m[3]}
        </Link>,
      );
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/** The coach's plain-text answer: paragraphs, bullet lists ("- "), numbered lists ("1. "), bold and in-app links. */
export function CoachText({ text }: { text: string }) {
  return (
    <div className="flex flex-col gap-3">
      {coachBlocks(text).map((b, i) =>
        b.kind === "p" ? (
          <p key={i}>
            {b.lines.map((l, j) => (
              <Fragment key={j}>
                {j > 0 && <br />}
                {inline(l)}
              </Fragment>
            ))}
          </p>
        ) : b.kind === "ul" ? (
          <ul key={i} className="flex list-disc flex-col gap-1 pl-5 marker:text-brass">
            {b.lines.map((l, j) => (
              <li key={j}>{inline(l)}</li>
            ))}
          </ul>
        ) : (
          <ol key={i} className="flex list-decimal flex-col gap-1 pl-5 marker:font-semibold marker:text-ink-soft">
            {b.lines.map((l, j) => (
              <li key={j}>{inline(l)}</li>
            ))}
          </ol>
        ),
      )}
    </div>
  );
}

function BoardCard({ board }: { board: CoachBoard }) {
  const white = board.fen.split(" ")[1] === "w";
  return (
    <figure className="mt-3 max-w-[300px]">
      <Board
        fen={board.fen}
        orientation={white ? "white" : "black"}
        arrows={board.arrows.map((a) => ({ ...a, tone: "brass" as const }))}
        sound={false}
        label={board.caption || "Position from the coach"}
      />
      {board.caption && <figcaption className="mt-1.5 text-small text-ink-soft">{board.caption}</figcaption>}
    </figure>
  );
}

function ProposalCard({ p }: { p: CoachProposal }) {
  const [state, setState] = useState<"idle" | "busy" | "added" | "had" | "error">("idle");
  const add = async () => {
    setState("busy");
    try {
      const res = await fetch("/api/train/add", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ fen: p.fen, uci: p.uci }),
      });
      const j = (await res.json()) as { added?: boolean };
      setState(!res.ok ? "error" : j.added ? "added" : "had");
    } catch {
      setState("error");
    }
  };
  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-panel border border-line-strong bg-surface px-4 py-3">
      <p className="min-w-0 text-small">
        <span className="font-semibold">Review {p.san} in this position</span>
        {p.why && <span className="block text-ink-soft">{p.why}</span>}
      </p>
      {state === "added" || state === "had" ? (
        <p className="flex items-center gap-1.5 text-small text-good">
          <Check aria-hidden className="size-4" />
          {state === "added" ? "Added to your reviews" : "Already in your reviews"}
        </p>
      ) : (
        <Button variant="secondary" onClick={() => void add()} disabled={state === "busy"} icon={<BookmarkPlus aria-hidden className="size-4" />}>
          {state === "error" ? "Try again" : "Add to my reviews"}
        </Button>
      )}
    </div>
  );
}

function Answer({ m }: { m: Pick<CoachMessage, "text" | "boards" | "proposals"> }) {
  return (
    <div className="text-body">
      <CoachText text={m.text} />
      {m.boards?.map((b, i) => <BoardCard key={i} board={b} />)}
      {m.proposals?.map((p, i) => <ProposalCard key={i} p={p} />)}
    </div>
  );
}

type Pending = { text: string; status: string | null; boards: CoachBoard[]; proposals: CoachProposal[] };

export function CoachChat({
  threadId,
  onThread,
  context,
  starters,
  compact = false,
}: {
  threadId: string | null;
  onThread?: (id: string) => void;
  context: ScreenContext | null;
  starters: string[];
  compact?: boolean;
}) {
  const [messages, setMessages] = useState<CoachMessage[]>([]);
  const [loadingThread, setLoadingThread] = useState(Boolean(threadId));
  const [pending, setPending] = useState<Pending | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [useContext, setUseContext] = useState(true);
  /** The last question is being answered in another place (the side panel): shown as "still answering". */
  const [elsewhere, setElsewhere] = useState(false);
  const thread = useRef<string | null>(threadId);
  /** A conversation this chat started itself: its messages are already on the screen, so it isn't read again. */
  const own = useRef<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => () => abort.current?.abort(), []);

  // Load an existing conversation.
  useEffect(() => {
    thread.current = threadId;
    // The first answer of a new conversation gives it its id. Reading the conversation again at that
    // moment replaced the list on the screen with what was saved so far, which could be nothing: the
    // question you had just asked vanished and only "Thinking…" was left.
    if (!threadId || own.current === threadId) return;
    let live = true;
    let again: ReturnType<typeof setTimeout> | null = null;
    let tries = 0;
    const read = () =>
      fetch(`/api/coach?thread=${encodeURIComponent(threadId)}`)
        .then(async (r) => {
          const j = (await r.json().catch(() => null)) as CoachMessage[] | { error?: string } | null;
          if (!r.ok || !Array.isArray(j)) throw new Error((j && !Array.isArray(j) && j.error) || "Couldn't load this conversation.");
          return j;
        })
        .then((m) => {
          if (!live) return;
          setLoadingThread(false);
          setError(null);
          setMessages(m);
          // Opened from the side panel while the coach was still answering there: the answer is looked for until it is saved.
          // (A question and its answer are saved together, so a conversation with nothing saved yet is one still being answered.)
          const waiting = m.length === 0 || m.at(-1)!.role === "user";
          setElsewhere(waiting && tries < 60);
          if (waiting && tries++ < 60) again = setTimeout(read, 2500);
        })
        .catch((err: unknown) => {
          if (!live) return;
          setLoadingThread(false);
          setError(err instanceof Error ? err.message : "Couldn't load this conversation.");
        });
    void read();
    return () => {
      live = false;
      if (again) clearTimeout(again);
    };
  }, [threadId]);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [messages, pending?.text, pending?.boards.length]);

  const send = useCallback(
    async (question: string) => {
      const q = question.trim();
      if (!q || pending) return;
      setError(null);
      setDraft("");
      const ctx = useContext ? context : null;
      setMessages((m) => [...m, { id: -Date.now(), role: "user", text: q, screen: ctx?.screen }]);
      const p: Pending = { text: "", status: "Thinking…", boards: [], proposals: [] };
      setPending({ ...p });
      const ctrl = new AbortController();
      abort.current = ctrl;
      try {
        const res = await fetch("/api/coach", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ question: q, threadId: thread.current, context: ctx }),
          signal: ctrl.signal,
        });
        if (!res.ok || !res.body) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error ?? "The coach couldn't answer.");
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buf = "";
        let finished = false;
        while (!finished) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += decoder.decode(value, { stream: true });
          let idx;
          while ((idx = buf.indexOf("\n\n")) >= 0) {
            const chunk = buf.slice(0, idx);
            buf = buf.slice(idx + 2);
            if (!chunk.startsWith("data: ")) continue;
            const e = JSON.parse(chunk.slice(6)) as CoachEvent;
            if (e.type === "thread") {
              own.current = e.id;
              if (thread.current !== e.id) onThread?.(e.id);
              thread.current = e.id;
            } else if (e.type === "text") {
              p.text += e.delta;
              p.status = null;
            } else if (e.type === "status") p.status = e.text;
            else if (e.type === "reset") {
              p.text = "";
              p.status = e.reason;
            } else if (e.type === "board") p.boards.push(e.board);
            else if (e.type === "proposal") p.proposals.push(e.proposal);
            else if (e.type === "error") throw new Error(e.message);
            else if (e.type === "done") {
              setMessages((m) => [...m, { id: Date.now(), role: "assistant", text: e.text, boards: [...p.boards], proposals: [...p.proposals] }]);
              finished = true;
            }
            setPending(finished ? null : { ...p, boards: [...p.boards], proposals: [...p.proposals] });
          }
        }
        if (!finished) throw new Error("The answer was cut off. Try again.");
      } catch (err) {
        if (!ctrl.signal.aborted) setError((err as Error).message);
        setPending(null);
      } finally {
        abort.current = null;
      }
    },
    [context, onThread, pending, useContext],
  );

  const stop = () => {
    abort.current?.abort();
    setPending(null);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className={`min-h-0 flex-1 ${compact ? "overflow-y-auto pr-1" : ""}`}>
        {loadingThread && messages.length === 0 && !pending && (
          <div className="skeleton h-28 w-full rounded-panel" aria-busy aria-label="Loading conversation" />
        )}
        {!loadingThread && messages.length === 0 && !pending && !elsewhere && !error && (
          <ul className={`grid auto-rows-fr gap-2 ${compact ? "" : "sm:grid-cols-2"}`} aria-label="Questions to start with">
            {starters.map((q) => (
              <li key={q} className="flex">
                <button
                  type="button"
                  onClick={() => void send(q)}
                  className="flex min-h-14 w-full items-center rounded-panel border border-line bg-surface px-4 py-3 text-left text-small hover:border-line-strong"
                >
                  {q}
                </button>
              </li>
            ))}
          </ul>
        )}
        <ol className="flex flex-col gap-6" aria-live="polite">
          {messages.map((m) =>
            m.role === "user" ? (
              <li key={m.id} className="self-end max-w-[85%] break-words rounded-panel bg-surface-sunk px-4 py-2.5 text-body">
                {m.text}
                {m.screen && <span className="mt-0.5 block text-caption text-ink-soft">About the {m.screen.toLowerCase()}</span>}
              </li>
            ) : (
              <li key={m.id}>
                <Answer m={m} />
              </li>
            ),
          )}
          {pending && (
            <li>
              {pending.text ? <Answer m={pending} /> : null}
              {pending.status && (
                <p className="mt-2 flex items-center gap-2 text-small text-ink-soft">
                  <span aria-hidden className="size-2 animate-pulse rounded-full bg-brass" />
                  {pending.status}
                </p>
              )}
              {!pending.text && pending.boards.length > 0 && pending.boards.map((b, i) => <BoardCard key={i} board={b} />)}
            </li>
          )}
        </ol>
        {elsewhere && !pending && (
          <p role="status" className="mt-4 flex items-center gap-2 text-small text-ink-soft">
            <span aria-hidden className="size-2 animate-pulse rounded-full bg-brass" />
            The coach is still answering this. The answer appears here when it is ready.
          </p>
        )}
        {error && <p className="mt-4 text-body text-blunder">{error}</p>}
        <div ref={end} />
      </div>

      <form
        className={compact ? "mt-4" : "sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] z-10 mt-4 border-t border-line bg-paper/95 pb-2 pt-3 backdrop-blur-sm lg:bottom-0"}
        onSubmit={(e) => {
          e.preventDefault();
          void send(draft);
        }}
      >
        {context && (
          <label className="mb-2 flex items-center gap-2 text-small text-ink-soft">
            <input type="checkbox" checked={useContext} onChange={(e) => setUseContext(e.target.checked)} className="size-4 accent-[var(--brass)]" />
            Ask about what&apos;s on the {context.screen.toLowerCase()}
          </label>
        )}
        <div className="flex items-end gap-2 rounded-panel border border-line-strong bg-surface p-2 pl-4 focus-within:border-brass">
          <label htmlFor={compact ? "ask-panel" : "ask"} className="sr-only">
            Ask the coach
          </label>
          <textarea
            id={compact ? "ask-panel" : "ask"}
            rows={1}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void send(draft);
              }
            }}
            placeholder={context && useContext ? "Why is this move bad? What's the plan here?" : "Ask about a position, opening or game"}
            className="max-h-40 min-h-11 flex-1 resize-none bg-transparent py-2.5 text-body outline-none placeholder:text-ink-faint [field-sizing:content]"
          />
          {pending ? (
            <button type="button" onClick={stop} aria-label="Stop" className="grid size-10 shrink-0 place-items-center rounded-control bg-surface-sunk text-ink">
              <Square aria-hidden className="size-4" />
            </button>
          ) : (
            <button
              type="submit"
              aria-label="Ask"
              disabled={!draft.trim()}
              className="grid size-10 shrink-0 place-items-center rounded-control bg-brass text-brass-ink transition-opacity disabled:border disabled:border-line-strong disabled:bg-surface-sunk disabled:text-ink-soft"
            >
              <ArrowUp aria-hidden className="size-5" />
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
