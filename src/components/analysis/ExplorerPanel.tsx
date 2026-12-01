"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { MaiaTable } from "@/components/analysis/MaiaTable";
import { MoveText } from "@/components/board/MoveText";
import { ScoreBar } from "@/components/ui/OutcomeBar";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { sideToMove } from "@/lib/chess/position";
import type { Color } from "@/lib/chess/types";
import { masterGameHref } from "@/lib/openings/master-game";

interface ExplorerMove {
  uci: string;
  san: string;
  white: number;
  draws: number;
  black: number;
}
export interface ExplorerData {
  white: number;
  draws: number;
  black: number;
  moves: ExplorerMove[];
  topGames: { id: string; winner: "white" | "black" | null; white: { name: string; rating: number }; black: { name: string; rating: number }; year: number }[];
  opening: { eco: string; name: string } | null;
  source?: "reference" | "lichess";
}
export type ExplorerResp = { ok: true; data: ExplorerData } | { ok: false; reason: string; message: string };
interface MineData {
  total: number;
  moves: { uci: string; san: string; games: number; score: number }[];
}
type Tab = "masters" | "lichess" | "club" | "human" | "mine" | "book";
type BookData = { id: string; name: string; moves: { uci: string; san: string; weight: number; share: number }[]; error?: string }[];

/** Reads JSON from the app's own server for an address; null until it has answered for that address. Aborts stale requests when stepping rapidly. */
export function useJson<T>(url: string | null, debounceMs = 0): T | null {
  const [state, setState] = useState<{ url: string; data: T } | null>(null);
  useEffect(() => {
    if (!url) return;
    let live = true;
    const ac = new AbortController();
    const run = () => {
      fetch(url, { signal: ac.signal })
        .then((r) => (r.ok ? (r.json() as Promise<T>) : Promise.reject(new Error("bad status"))))
        .then((data) => live && setState({ url, data }))
        .catch(() => {});
    };
    const timer = debounceMs > 0 ? setTimeout(run, debounceMs) : null;
    if (debounceMs <= 0) run();
    return () => {
      live = false;
      if (timer !== null) clearTimeout(timer);
      ac.abort();
    };
  }, [url, debounceMs]);
  return state && state.url === url ? state.data : null;
}

/**
 * What has been played from the position on the board: by masters, by players at your level, at club
 * level, by a human-like engine, in your own games and in your opening books. Choosing a move plays it
 * on the board. The same panel on the analysis board and on every game screen (watching, finished, reviewed).
 */
export function ExplorerPanel({
  fen,
  start,
  moves,
  onPlay,
  masters: given,
}: {
  fen: string;
  /** The game's starting position and the moves that led to the one shown, for the human-like engine. */
  start: string;
  moves: string[];
  onPlay: (uci: string) => void;
  /** The masters' numbers for this position when the screen has read them already (it also wants the opening's name). */
  masters?: ExplorerResp | null;
}) {
  const [tab, setTab] = useState<Tab>("masters");
  const at = encodeURIComponent(fen);
  const own = useJson<ExplorerResp>(given === undefined && tab === "masters" ? `/api/explorer?db=masters&fen=${at}` : null);
  const masters = given === undefined ? own : given;
  const lichess = useJson<ExplorerResp>(tab === "lichess" ? `/api/explorer?db=lichess&fen=${at}` : null);
  // Club level: your reference databases, games whose players average under 1500 (or 1700 when there are too few).
  const club = useJson<ExplorerResp & { band?: [number, number]; exact?: boolean }>(tab === "club" ? `/api/explorer?db=club&fen=${at}` : null);
  const mine = useJson<MineData>(tab === "mine" ? `/api/prep?fen=${at}` : null);
  const books = useJson<BookData>(tab === "book" ? `/api/books?fen=${at}` : null);
  const turn: Color = sideToMove(fen);
  return (
    <div>
      <SegmentedControl
        label="Which games"
        value={tab}
        onChange={setTab}
        className="flex-wrap"
        options={[
          { value: "masters", label: "Masters" },
          { value: "lichess", label: "Your level" },
          { value: "club", label: "Club level" },
          { value: "human", label: "Human (Maia)" },
          { value: "mine", label: "My games" },
          { value: "book", label: "Book" },
        ]}
      />
      <div className="mt-2">
        {tab === "human" ? (
          <MaiaTable fen={fen} start={start} moves={moves} onPlay={onPlay} />
        ) : tab === "book" ? (
          <BookTable data={books} onPlay={onPlay} />
        ) : tab === "mine" ? (
          <MineTable data={mine} onPlay={onPlay} mover={turn} />
        ) : (
          <>
            <ExplorerTable resp={tab === "masters" ? masters : tab === "club" ? club : lichess} onPlay={onPlay} showGames={tab === "masters"} />
            {tab === "club" && club?.ok && club.band && (
              <p className="mt-1 text-caption text-ink-soft">
                From your reference databases: games where the players average under {club.band[1]}
                {club.exact === false ? ", counted from a large sample of them" : ""}.
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
}

const fmt = new Intl.NumberFormat("en-GB");
const total = (d: { white: number; draws: number; black: number }) => d.white + d.draws + d.black;

const ResultBar = ({ d }: { d: { white: number; draws: number; black: number } }) => (
  <ScoreBar white={d.white} draws={d.draws} black={d.black} />
);

function ExplorerTable({ resp, onPlay, showGames }: { resp: ExplorerResp | null; onPlay: (uci: string) => void; showGames: boolean }) {
  if (!resp) return <div className="skeleton mt-2 h-24 w-full rounded-control" aria-busy aria-label="Looking up position" />;
  if (!resp.ok) {
    return (
      <p className="py-3 text-small text-ink-soft">
        {resp.message}
        {resp.reason === "needs-token" && (
          <>
            {" "}
            <Link href="/settings" className="font-semibold text-brass-text underline-offset-2 hover:underline">
              Add a Lichess token in Settings
            </Link>
          </>
        )}
      </p>
    );
  }
  const d = resp.data;
  if (d.moves.length === 0) return <p className="py-3 text-small text-ink-soft">{d.source === "reference" ? "No games between players averaging 2200 or more reach this position in your databases." : "No games in this database reach this position."}</p>;
  const all = total(d) || 1;
  return (
    <>
      <div className="overflow-hidden rounded-panel border border-line bg-surface">
        <table className="w-full text-small">
          <thead>
            <tr className="border-b border-line bg-surface-sunk/60 text-caption text-ink-soft">
              <th scope="col" className="py-1.5 pl-2.5 text-left font-semibold">
                Move
              </th>
              <th scope="col" className="py-1.5 text-right font-semibold">
                Games
              </th>
              <th scope="col" className="py-1.5 text-right font-semibold">
                Share
              </th>
              <th scope="col" className="w-2/5 py-1.5 pl-4 pr-2.5 text-left font-semibold">
                White, draw, Black
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {d.moves.map((m) => (
              <tr key={m.uci} className="transition-colors hover:bg-surface-sunk">
                <td className="py-0.5 pl-1.5">
                  <button type="button" onClick={() => onPlay(m.uci)} className="rounded-[4px] px-1.5 py-1 font-semibold hover:bg-surface-sunk">
                    <MoveText san={m.san} />
                  </button>
                </td>
                <td className="tabular py-0.5 text-right">{fmt.format(total(m))}</td>
                <td className="tabular py-0.5 text-right text-ink-soft">{Math.round((total(m) / all) * 100)}%</td>
                <td className="py-0.5 pl-4 pr-2.5">
                  <ResultBar d={m} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {showGames && d.topGames.length > 0 && (
        <div className="mt-3">
          <p className="text-caption text-ink-soft">Master games from this position{d.source === "reference" ? ", from your databases" : ""}</p>
          <ul className="mt-1 flex flex-col">
            {d.topGames.slice(0, 5).map((g) => (
              <li key={g.id}>
                <Link href={masterGameHref(g.id)} className="flex items-baseline justify-between gap-3 rounded-control px-1.5 py-1 text-small hover:bg-surface-sunk">
                  <span className="min-w-0 truncate">
                    {g.white.name}
                    {g.white.rating ? ` (${g.white.rating})` : ""} vs {g.black.name}
                    {g.black.rating ? ` (${g.black.rating})` : ""}
                  </span>
                  <span className="tabular shrink-0 text-ink-soft">
                    {g.winner === "white" ? "1-0" : g.winner === "black" ? "0-1" : "½-½"}
                    {g.year ? `, ${g.year}` : ""}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}

/** Moves from your Polyglot opening books, by weight. */
function BookTable({ data, onPlay }: { data: BookData | null; onPlay: (uci: string) => void }) {
  if (!data) return <div className="skeleton h-24 w-full" />;
  if (data.length === 0)
    return (
      <p className="text-small text-ink-soft">
        Add a Polyglot opening book (.bin) in{" "}
        <Link href="/settings" className="font-semibold text-brass-text hover:underline">
          Settings
        </Link>{" "}
        to see its moves here.
      </p>
    );
  return (
    <div className="flex flex-col gap-3">
      {data.map((b) => (
        <div key={b.id}>
          {data.length > 1 && <p className="text-caption font-semibold text-ink-soft">{b.name}</p>}
          {b.error ? (
            <p className="text-small text-blunder">{b.error}</p>
          ) : b.moves.length === 0 ? (
            <p className="text-small text-ink-soft">Out of book: {b.name} has no moves here.</p>
          ) : (
            <ul>
              {b.moves.slice(0, 12).map((m) => (
                <li key={m.uci}>
                  <button type="button" onClick={() => onPlay(m.uci)} className="flex w-full items-center gap-3 rounded-control px-1 py-1 text-left hover:bg-surface-sunk">
                    <span className="w-14 shrink-0 text-small font-semibold">
                      <MoveText san={m.san} />
                    </span>
                    <span className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-line" aria-hidden>
                      <span className="block h-full rounded-full bg-brass" style={{ width: `${Math.max(2, Math.round(m.share * 100))}%` }} />
                    </span>
                    <span className="tabular w-12 shrink-0 text-right text-small text-ink-soft">{Math.round(m.share * 100)}%</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ))}
    </div>
  );
}

function MineTable({ data, onPlay, mover }: { data: MineData | null; onPlay: (uci: string) => void; mover: Color }) {
  if (!data) return <p className="py-3 text-small text-ink-soft">Looking through your games…</p>;
  if (data.moves.length === 0) return <p className="py-3 text-small text-ink-soft">None of your imported games reach this position (the first 12 moves of each are indexed).</p>;
  return (
    <div className="overflow-hidden rounded-panel border border-line bg-surface">
      <table className="w-full text-small">
        <thead>
          <tr className="border-b border-line bg-surface-sunk/60 text-caption text-ink-soft">
            <th scope="col" className="py-1.5 pl-2.5 text-left font-semibold">
              Move
            </th>
            <th scope="col" className="py-1.5 text-right font-semibold">
              Games
            </th>
            <th scope="col" className="py-1.5 pr-2.5 text-right font-semibold">
              {mover === "white" ? "White" : "Black"}&apos;s score
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {data.moves.map((m) => (
            <tr key={m.uci} className="transition-colors hover:bg-surface-sunk">
              <td className="py-0.5 pl-1.5">
                <button type="button" onClick={() => onPlay(m.uci)} className="rounded-[4px] px-1.5 py-1 font-semibold hover:bg-surface-sunk">
                  <MoveText san={m.san} />
                </button>
              </td>
              <td className="tabular py-0.5 text-right">{m.games}</td>
              <td className="tabular py-0.5 pr-2.5 text-right">{m.score}%</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
