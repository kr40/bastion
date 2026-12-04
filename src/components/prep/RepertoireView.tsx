"use client";

import { SecondScreenButton } from "@/components/prep/SecondScreenButton";
import { ArrowDownToLine, BookOpen, CopyPlus, Crosshair, FileUp, Gauge, Library, Pencil, Play, Plus, Timer, Trash2, X, Zap } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Button, ButtonLink } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/Dialog";
import type { Color } from "@/lib/chess/types";
import type { CommonMistake } from "@/server/common-mistakes";
import { moveReason } from "@/lib/chess/reason";
import { CoveragePanel } from "./CoveragePanel";
import { DeeperDialog } from "./DeeperDialog";
import { BookDialog, ImportDialog, NewSetDialog, SuggestDialog } from "./RepertoireDialogs";
import { CommonMistakeLine, CommonMistakesPanel, keyAfter, useCommonMistakes } from "./CommonMistakes";
import { Why } from "@/components/ui/More";
import { Num } from "@/components/ui/Text";

type Status = "new" | "learning" | "solid" | "shaky" | "untrained";
interface Row {
  fen: string;
  key: string;
  line: string[];
  path: string[];
  depth: number;
  san: string;
  uci: string;
  note: string | null;
  source: string;
  status: Status;
  due: number | null;
}
interface Left {
  who: "you" | "them";
  ply: number;
  played: string;
  expected?: string;
  fen: string;
  gameId: string;
  title: string;
  when: number | null;
}

const START_BOARD = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR";

const STATUS: Record<Status, { label: string; cls: string }> = {
  solid: { label: "Solid", cls: "bg-good-wash text-good" },
  learning: { label: "Learning", cls: "bg-surface-sunk text-ink" },
  shaky: { label: "Shaky", cls: "bg-blunder-wash text-blunder" },
  new: { label: "New", cls: "bg-inaccuracy-wash text-inaccuracy" },
  untrained: { label: "Not drilled", cls: "border border-line text-ink-soft" },
};

/** "1.e4 e5 2.Nf3" from a SAN list starting at the initial position. */
export function numbered(line: string[]): string {
  return line.map((san, i) => (i % 2 === 0 ? `${i / 2 + 1}.${san}` : san)).join(" ");
}

/** The SAN of the move about to be played after `line`, with its number ("3.Bb5" or "3…a6"). */
function nextMove(line: string[], san: string): string {
  const n = Math.floor(line.length / 2) + 1;
  if (line.length % 2 === 0) return `${n}.${san}`;
  return line.length > 0 ? san : `${n}…${san}`;
}

async function post(body: Record<string, unknown>) {
  const res = await fetch("/api/repertoire", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new Error((data.error as string) ?? "Something went wrong.");
  return data;
}

/** Your repertoire for one side: every prepared position with its training status, coverage of real play, and the ways to grow it. */
export function RepertoireView() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const side: Color = params.get("side") === "black" ? "black" : "white";
  const set = params.get("set")?.trim() || "main";
  const [rows, setRows] = useState<Row[] | null>(null);
  const [sets, setSets] = useState<{ set: string; moves: number }[]>([]);
  /** The library openings in this repertoire, and the ones that could be added. */
  const [openings, setOpenings] = useState<{ chosen: { slug: string; name: string; moves: number }[]; library: { slug: string; name: string }[] } | null>(null);
  /** The opening being taken out, between the first press and the confirming one. */
  const [removing, setRemoving] = useState<string | null>(null);
  const [left, setLeft] = useState<Left[]>([]);
  const [retention, setRetention] = useState<{ week: string; reviews: number; right: number }[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<"import" | "suggest" | "newSet" | "book" | null>(null);
  const [filter, setFilter] = useState<Status | "all">("all");
  const [loadedAt, setLoadedAt] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [lessonMoves, setLessonMoves] = useState<{ fen: string; uci: string; san: string }[]>([]);
  const common = useCommonMistakes(side);

  const go = useCallback(
    (next: { side?: Color; set?: string }) => {
      const q = new URLSearchParams();
      q.set("side", next.side ?? side);
      const s = next.set ?? set;
      if (s !== "main") q.set("set", s);
      router.replace(`${pathname}?${q}`, { scroll: false });
    },
    [pathname, router, set, side],
  );

  const load = useCallback(async () => {
    const readJson = async (url: string) => {
      const res = await fetch(url);
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((j as { error?: string }).error ?? "Couldn't load your repertoire.");
      return j;
    };
    const [t, l, r, lm] = await Promise.all([
      readJson(`/api/repertoire?tree=1&side=${side}&set=${encodeURIComponent(set)}`),
      set === "main" ? readJson(`/api/repertoire?left=1&side=${side}`) : Promise.resolve([]),
      readJson(`/api/repertoire?retention=1`),
      set === "main" ? readJson(`/api/repertoire?lessonMoves=1&side=${side}`) : Promise.resolve([]),
    ]);
    setError(null);
    setLessonMoves(Array.isArray(lm) ? (lm as { fen: string; uci: string; san: string }[]) : []);
    setLoadedAt(Date.now());
    setRows(Array.isArray(t.rows) ? (t.rows as Row[]) : []);
    setSets(Array.isArray(t.sets) ? (t.sets as { set: string; moves: number }[]) : []);
    setOpenings((t.openings as typeof openings) ?? null);
    setLeft(Array.isArray(l) ? (l as Left[]) : []);
    setRetention(Array.isArray(r) ? (r as { week: string; reviews: number; right: number }[]) : []);
  }, [side, set]);

  useEffect(() => {
    let live = true;
    const t = setTimeout(() => {
      if (live) load().catch((e: Error) => setError(e.message));
    }, 0);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [load]);

  const act = async (body: Record<string, unknown>) => {
    setError(null);
    setNotice(null);
    try {
      const r = await post({ side, set, ...body });
      await load();
      return r;
    } catch (e) {
      setError((e as Error).message);
      return null;
    }
  };

  const counts = useMemo(() => {
    const c: Record<Status, number> = { new: 0, learning: 0, solid: 0, shaky: 0, untrained: 0 };
    for (const r of rows ?? []) c[r.status]++;
    return c;
  }, [rows]);
  const due = (rows ?? []).filter((r) => r.due !== null && r.due <= loadedAt && r.status !== "new").length;
  const reviews = retention.reduce((n, w) => n + w.reviews, 0);
  const right = retention.reduce((n, w) => n + w.right, 0);
  const shown = (rows ?? []).filter((r) => filter === "all" || r.status === filter);

  const [confirmDeleteSet, setConfirmDeleteSet] = useState(false);

  return (
    <div className="mt-6 flex flex-col gap-10">
      {/* Which repertoire */}
      <div className="flex flex-wrap items-center gap-3">
        <div role="radiogroup" aria-label="Side" className="inline-flex rounded-control border border-line bg-surface-sunk p-0.5">
          {(["white", "black"] as const).map((s) => (
            <button
              key={s}
              role="radio"
              aria-checked={side === s}
              onClick={() => go({ side: s, set: "main" })}
              className={`h-9 rounded-[5px] px-4 text-small font-semibold transition-colors ${side === s ? "border border-line-strong/80 bg-surface text-ink shadow-[var(--shadow-xs)]" : "border border-transparent text-ink-soft hover:text-ink"}`}
            >
              As {s === "white" ? "White" : "Black"}
            </button>
          ))}
        </div>
        <label className="flex min-w-0 max-w-full items-center gap-2 text-small">
          <span className="shrink-0 text-ink-soft">Set</span>
          <select
            value={set}
            onChange={(e) => (e.target.value === "+new" ? setDialog("newSet") : go({ set: e.target.value }))}
            className="h-9 min-w-0 max-w-full rounded-control border border-line-strong bg-paper pl-3 text-small outline-none focus:border-brass"
          >
            {sets.map((s) => (
              <option key={s.set} value={s.set}>
                {s.set === "main" ? "Main repertoire" : s.set} ({s.moves})
              </option>
            ))}
            {/* Before the sets have been read there is no count to show; "main (0)" then looked like an empty repertoire. */}
            {!sets.some((s) => s.set === set) && <option value={set}>{set === "main" ? "Main repertoire" : set}{rows === null ? "" : " (0)"}</option>}
            <option value="+new">New experimental set…</option>
          </select>
        </label>
        {set !== "main" && (rows?.length ?? 0) > 0 && (
          <Button
            variant="quiet"
            icon={<CopyPlus aria-hidden className="size-4" />}
            onClick={async () => {
              const r = (await act({ action: "copyToMain" })) as { added: number; kept: number } | null;
              if (r) setNotice(`Copied ${r.added} ${r.added === 1 ? "move" : "moves"} to your main repertoire.${r.kept ? ` Kept your own move in ${r.kept} ${r.kept === 1 ? "position" : "positions"}.` : ""}`);
            }}
          >
            Copy to main
          </Button>
        )}
        {set !== "main" && (
          <Button variant="quiet" icon={<Trash2 aria-hidden className="size-4" />} onClick={() => setConfirmDeleteSet(true)}>
            Delete set
          </Button>
        )}
        <div className="ml-auto flex flex-wrap gap-2">
          <Button variant="secondary" icon={<FileUp aria-hidden className="size-4" />} onClick={() => setDialog("import")}>
            Import PGN
          </Button>
          <Button variant="secondary" icon={<Plus aria-hidden className="size-4" />} onClick={() => setDialog("suggest")}>
            From my games
          </Button>
          <Button variant="secondary" icon={<BookOpen aria-hidden className="size-4" />} onClick={() => setDialog("book")}>
            From a book
          </Button>
        </div>
      </div>

      {(error || notice) && (
        <p role={error ? "alert" : "status"} className={`-mt-6 text-small ${error ? "text-blunder" : "text-good"}`}>
          {error ?? notice}
        </p>
      )}

      {/* The openings you play: chosen in setup, changed here. */}
      {set === "main" && openings && (
        <section aria-labelledby="rep-openings" className="-mt-4">
          <h2 id="rep-openings" className="text-small font-semibold text-ink-soft">
            Openings you play as {side === "white" ? "White" : "Black"}
          </h2>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {openings.chosen.map((o) =>
              removing === o.slug ? (
                <span key={o.slug} className="inline-flex h-9 items-center gap-2 rounded-control border border-blunder px-3 text-small">
                  Take out the {o.name}?
                  <button
                    type="button"
                    className="font-semibold text-blunder underline-offset-2 hover:underline"
                    onClick={async () => {
                      setRemoving(null);
                      const r = (await act({ action: "removeOpening", slug: o.slug })) as { removed: number } | null;
                      if (r) setNotice(`Took the ${o.name} out: ${r.removed} ${r.removed === 1 ? "move" : "moves"}. Its lesson is still in Openings.`);
                    }}
                  >
                    Take it out
                  </button>
                  <button type="button" className="font-semibold text-ink-soft underline-offset-2 hover:underline" onClick={() => setRemoving(null)}>
                    Keep it
                  </button>
                </span>
              ) : (
                <span key={o.slug} className="inline-flex h-9 items-center gap-1 rounded-control border border-line-strong pl-3 pr-1 text-small">
                  <Link href={`/learn/${o.slug}`} className="font-semibold underline-offset-2 hover:underline" title={`${o.moves} of your moves come from this opening's lesson`}>
                    {o.name}
                  </Link>
                  <button type="button" aria-label={`Take the ${o.name} out of your repertoire`} title="Take it out of your repertoire" onClick={() => setRemoving(o.slug)} className="grid size-7 place-items-center rounded-control text-ink-soft hover:bg-surface-sunk hover:text-ink">
                    <X aria-hidden className="size-4" />
                  </button>
                </span>
              ),
            )}
            {openings.chosen.length === 0 && <span className="text-small text-ink-soft">None from the library yet.</span>}
            <label className="min-w-0 max-w-full">
              <span className="sr-only">Add an opening from the library</span>
              <select
                value=""
                onChange={async (e) => {
                  const slug = e.target.value;
                  const name = openings.library.find((o) => o.slug === slug)?.name;
                  if (!slug) return;
                  const r = (await act({ action: "addOpening", slug })) as { added: number; conflicts: unknown[] } | null;
                  if (r) setNotice(`Added the ${name}: ${r.added} ${r.added === 1 ? "move" : "moves"}.${r.conflicts.length ? ` In ${r.conflicts.length} ${r.conflicts.length === 1 ? "place" : "places"} you already had a move of your own, so it was kept.` : ""}`);
                }}
                // A select is as wide as its longest name; on a phone that is wider than the page.
                className="h-9 max-w-full rounded-control border border-line-strong bg-surface pl-3 text-small"
              >
                <option value="">Add an opening…</option>
                {openings.library.map((o) => (
                  <option key={o.slug} value={o.slug}>
                    {o.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </section>
      )}

      {set === "main" && lessonMoves.length > 0 && (
        <p role="status" className="-mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-panel border border-line px-4 py-3 text-small">
          <span className="min-w-0 flex-1">
            <Num>{lessonMoves.length}</Num> {lessonMoves.length === 1 ? "move" : "moves"} as {side === "white" ? "White" : "Black"} from lessons you finished {lessonMoves.length === 1 ? "is" : "are"} in your opening review but not in your repertoire.
          </span>
          <Button
            variant="secondary"
            className="h-9"
            onClick={async () => {
              const r = (await act({ action: "addMany", moves: lessonMoves.map(({ fen, uci }) => ({ fen, uci })), from: "lessons" })) as { added: number } | null;
              if (r) setNotice(`Added ${r.added} ${r.added === 1 ? "move" : "moves"} from your lessons to your repertoire.`);
            }}
          >
            Add them
          </Button>
        </p>
      )}

      {/* Summary */}
      <section aria-label="Summary" className="-mt-4 grid gap-x-10 gap-y-4 sm:grid-cols-[auto_1fr]">
        <div>
          <p className="font-display text-h2 tabular">{rows?.length ?? "–"}</p>
          <p className="text-small text-ink-soft">prepared positions</p>
        </div>
        <div className="flex flex-col justify-center gap-2">
          <p className="flex flex-wrap gap-x-4 gap-y-1 text-small">
            {(["solid", "learning", "shaky", "new", "untrained"] as const).map((s) => (
              <button
                key={s}
                onClick={() => setFilter(filter === s ? "all" : s)}
                aria-pressed={filter === s}
                className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 ${STATUS[s].cls} ${filter === s ? "ring-2 ring-brass" : ""}`}
              >
                <span className="tabular font-semibold">{counts[s]}</span> {STATUS[s].label.toLowerCase()}
              </button>
            ))}
          </p>
          <p className="text-small text-ink-soft">
            {set !== "main"
              ? "Experimental sets aren't drilled. Copy one to your main repertoire when you decide to play it."
              : reviews > 0
                ? (
                    <>
                      Last 8 weeks: <Num>{reviews}</Num> opening answers, <Num>{Math.round((right / reviews) * 100)}%</Num> right first time.
                    </>
                  )
                : "No opening reviews in the last 8 weeks yet."}
          </p>
        </div>
        {set === "main" && (
          <div className="flex flex-wrap gap-2 sm:col-span-2">
            <ButtonLink href="/train/openings" variant="primary" icon={<Zap aria-hidden className="size-4" />}>
              {due > 0 ? `Review ${due} due` : "Review openings"}
            </ButtonLink>
            <ButtonLink href="/train/openings/timed" icon={<Timer aria-hidden className="size-4" />}>
              Timed round
            </ButtonLink>
          </div>
        )}
      </section>

      <CoveragePanel side={side} set={set} onAdd={(fen, uci) => act({ action: "add", fen, uci })} />

      {/* The tree */}
      <section aria-labelledby="lines-heading">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 id="lines-heading" className="text-h3">
            Your lines
          </h2>
          {filter !== "all" && (
            <button className="text-small text-brass-text hover:underline" onClick={() => setFilter("all")}>
              Show all {rows?.length}
            </button>
          )}
        </div>
        {rows === null ? (
          <div className="skeleton mt-4 h-48 w-full" />
        ) : rows.length === 0 ? (
          <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-small text-ink-soft">
            <span>
              Nothing here yet.
              {/* The opening review can have cards while this is empty: they come from lessons, and a lesson's moves are only yours once you add them. */}
              {set === "main" && lessonMoves.length > 0 && (
                <>
                  {" "}
                  <Num>{lessonMoves.length}</Num> {lessonMoves.length === 1 ? "move" : "moves"} from your lessons can be added above.
                </>
              )}
            </span>
            <Why label="How to fill your repertoire">
              Add an opening from its page in the{" "}
              <Link href="/learn" className="text-brass-text hover:underline">
                Library
              </Link>
              , choose answers on the{" "}
              <Link href={`/learn/prep/board?side=${side}`} className="text-brass-text hover:underline">
                prep board
              </Link>
              , import a PGN, or add the moves you already play from your games.
              {set === "main" && lessonMoves.length > 0 && " The moves of lessons you finished are practiced in your opening review, but they are not part of this repertoire until you press \u201cAdd them\u201d above."}
            </Why>
          </div>
        ) : shown.length === 0 ? (
          <p className="mt-3 text-small text-ink-soft">
            No {STATUS[filter as Status].label.toLowerCase()} moves in this set.{" "}
            <button type="button" className="font-semibold text-brass-text hover:underline" onClick={() => setFilter("all")}>
              Show all {rows.length}
            </button>
          </p>
        ) : (
          <ul className="mt-3 border-t border-line">
            {shown.map((r) => (
              <LineRow key={r.key} row={r} side={side} drillable={set === "main"} onAct={act} onChanged={() => void load()} common={set === "main" ? common.byKey.get(keyAfter(r.fen, r.uci) ?? "") : undefined} />
            ))}
          </ul>
        )}
      </section>

      {set === "main" && <CommonMistakesPanel side={side} data={common} empty={!rows || rows.length === 0} />}

      {set === "main" && left.length > 0 && (
        <section aria-labelledby="left-heading">
          <h2 id="left-heading" className="text-h3">
            Where your games left your lines
          </h2>
          <p className="mt-1 text-small text-ink-soft">Your recent games as {side}, the move where each one went outside what you&apos;ve prepared.</p>
          <ul className="mt-3 border-t border-line">
            {left.slice(0, 12).map((l) => (
              <li key={l.gameId} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-line py-2 text-small">
                <Link href={`/games/${l.gameId}`} className="min-w-0 flex-1 truncate hover:text-brass-text">
                  {l.title}
                  {l.when ? <span className="text-ink-soft"> ({new Date(l.when).toLocaleDateString()})</span> : null}
                </Link>
                <span className="shrink-0">
                  {l.who === "you" ? (
                    <>
                      You played <b>{l.played}</b> instead of <b>{l.expected}</b>
                    </>
                  ) : (
                    <>
                      They played <b>{l.played}</b>, which you haven&apos;t prepared
                    </>
                  )}
                </span>
                <ButtonLink href={`/learn/prep/board?side=${side}&fen=${encodeURIComponent(l.fen)}`} variant="quiet" className="h-8 px-2">
                  Prepare
                </ButtonLink>
              </li>
            ))}
          </ul>
        </section>
      )}

      {dialog === "import" && <ImportDialog side={side} set={set} onClose={() => setDialog(null)} onDone={load} />}
      {confirmDeleteSet && (
        <ConfirmDialog
          title={`Delete "${set}"?`}
          body={`Delete the set “${set}” and its ${rows?.length ?? 0} moves? This can't be undone.`}
          confirmLabel="Delete set"
          tone="danger"
          onConfirm={() => {
            void act({ action: "deleteSet" }).then((ok) => ok && go({ set: "main" }));
          }}
          onClose={() => setConfirmDeleteSet(false)}
        />
      )}
      {dialog === "book" && <BookDialog side={side} set={set} onClose={() => setDialog(null)} onDone={load} />}
      {dialog === "suggest" && <SuggestDialog side={side} set={set} onClose={() => setDialog(null)} onDone={load} />}
      {dialog === "newSet" && (
        <NewSetDialog
          taken={sets.map((s) => s.set)}
          onClose={() => setDialog(null)}
          onCreate={(name) => {
            setDialog(null);
            go({ set: name });
          }}
        />
      )}
    </div>
  );
}

function LineRow({
  row: r,
  side,
  drillable,
  onAct,
  onChanged,
  common,
}: {
  row: Row;
  side: Color;
  drillable: boolean;
  onAct: (b: Record<string, unknown>) => Promise<unknown>;
  /** After moves were added from here: reload the tree. */
  onChanged: () => void;
  /** Common mistakes at your level in the position after this move. */
  common?: CommonMistake[];
}) {
  const [editing, setEditing] = useState(false);
  const [deeper, setDeeper] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [note, setNote] = useState(r.note ?? "");
  // Why this move, from the board (PLAN-3 phase 27), when you haven't written a note.
  const reason = moveReason(r.fen, r.uci);
  const s = STATUS[r.status];
  return (
    <li className="border-b border-line py-2 pl-[calc(var(--rep-depth)*0.4rem)] sm:pl-[calc(var(--rep-depth)*0.75rem)]" style={{ "--rep-depth": Math.min(r.depth, 8) } as React.CSSProperties}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="min-w-0 flex-1 text-small">
          <span className="text-ink-soft">{r.line.length ? numbered(r.line) : r.fen.split(" ")[0] !== START_BOARD ? "From a set-up position:" : ""} </span>
          <b className="whitespace-nowrap">{nextMove(r.line, r.san)}</b>
          {!r.note && reason && <span className="ml-2 text-caption text-ink-soft">{reason}</span>}
        </span>
        <span className={`rounded-full px-2 py-0.5 text-caption font-semibold ${s.cls}`}>{s.label}</span>
        <span className="flex flex-wrap items-center">
          <IconLink href={`/learn/prep/board?side=${side}&fen=${encodeURIComponent(r.fen)}`} label="Open on the prep board" icon={<Crosshair className="size-4" />} />
          {drillable && r.path.length > 0 && (
            <IconLink href={`/train/openings/line?side=${side}&line=${r.path.concat(r.uci).join(",")}`} label="Drill this line" icon={<Gauge className="size-4" />} />
          )}
          <IconLink href={`/train/practice?side=${side}&fen=${encodeURIComponent(r.fen)}`} label="Play it out against the bot" icon={<Play className="size-4" />} />
          {/* A line that starts from the usual position can be shown, move by move, on the second screen. */}
          {(r.line.length > 0 || r.fen.split(" ")[0] === START_BOARD) && <SecondScreenButton compact sans={[...r.line, r.san]} title={`Your repertoire as ${side === "white" ? "White" : "Black"}: ${nextMove(r.line, r.san)}`} />}
          {drillable && (
            <button type="button" title="Go deeper" aria-label={`Go deeper from ${r.san}`} onClick={() => setDeeper(true)} className="grid size-8 place-items-center rounded-control text-ink-soft hover:bg-surface-sunk hover:text-ink">
              <ArrowDownToLine aria-hidden className="size-4" />
            </button>
          )}
          <IconLink href={`/games/databases/report?fen=${encodeURIComponent(r.fen)}`} label="Model games from this position" icon={<Library className="size-4" />} />
          <button type="button" title="Note" aria-label="Edit note" onClick={() => setEditing((e) => !e)} className="grid size-8 place-items-center rounded-control text-ink-soft hover:bg-surface-sunk hover:text-ink">
            <Pencil aria-hidden className="size-4" />
          </button>
          <button
            type="button"
            title="Remove from repertoire"
            aria-label={`Remove ${r.san} from repertoire`}
            onClick={() => setConfirmRemove(true)}
            className="grid size-8 place-items-center rounded-control text-ink-soft transition-colors hover:bg-surface-sunk hover:text-blunder"
          >
            <Trash2 aria-hidden className="size-4" />
          </button>
        </span>
      </div>
      {confirmRemove && (
        <ConfirmDialog
          title={`Remove ${r.san}?`}
          body={`Remove ${r.san} here? Lines that only continue from it stay in your repertoire but won't show in this tree.`}
          confirmLabel="Remove"
          tone="danger"
          onConfirm={() => void onAct({ action: "remove", fen: r.fen })}
          onClose={() => setConfirmRemove(false)}
        />
      )}
      {deeper && <DeeperDialog side={side} fromPath={[...r.path, r.uci]} title={`after ${nextMove(r.line, r.san)}`} onClose={() => setDeeper(false)} onDone={onChanged} />}
      {common && common.length > 0 && (
        <ul className="mt-1 flex flex-col gap-0.5 text-caption text-ink-soft">
          {common.map((m) => (
            <li key={m.id} className="border-l-2 border-blunder pl-2">
              <CommonMistakeLine m={m} side={side} />
            </li>
          ))}
        </ul>
      )}
      {editing ? (
        <form
          className="mt-1 flex gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            await onAct({ action: "note", fen: r.fen, note });
            setEditing(false);
          }}
        >
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Why this move, the plan, what to watch for"
            className="h-9 min-w-0 flex-1 rounded-control border border-line-strong bg-surface px-2 text-small"
            maxLength={2000}
            autoFocus
          />
          <Button type="submit" className="h-9">
            Save
          </Button>
        </form>
      ) : (
        r.note && <p className="mt-0.5 text-small italic text-ink-soft">{r.note}</p>
      )}
    </li>
  );
}

function IconLink({ href, label, icon }: { href: string; label: string; icon: React.ReactNode }) {
  return (
    <Link href={href} title={label} aria-label={label} className="grid size-8 place-items-center rounded-control text-ink-soft hover:bg-surface-sunk hover:text-ink">
      {icon}
    </Link>
  );
}
