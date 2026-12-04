"use client";

import { ChevronLeft, ChevronRight, Radio } from "lucide-react";
import type { ReactNode } from "react";
import { EventNews, EventStandings, EventStream } from "@/components/watch/EventTables";
import type { Round, RoundGame } from "@/server/watch";
import { POINTS, resultPill } from "./points";
import { Flag, PlayerName } from "./PlayerName";

const more = "inline-flex min-h-8 items-center text-small font-semibold text-brass-text underline-offset-4 hover:underline";

/** One pairing as a short line: White, the points (or "playing"), Black. */
function Pairing({ g, live, onOpen, chosen }: { g: RoundGame; live: boolean; onOpen: () => void; chosen?: boolean }) {
  const [w, b] = g.players;
  const pts = POINTS[g.status];
  return (
    <button type="button" onClick={onOpen} aria-pressed={chosen} className={`grid w-full grid-cols-[minmax(0,1fr)_3.5rem_minmax(0,1fr)] items-center gap-x-2 rounded-control px-1.5 py-1.5 text-left text-small hover:bg-surface-sunk ${chosen ? "bg-surface" : ""}`}>
      <span className="flex min-w-0 items-center justify-end gap-1.5">
        <PlayerName name={w.name} title={w.title} strong={pts?.[0] === "1"} />
        <Flag fed={w.fed} />
      </span>
      {pts ? (
        <span className="flex items-center justify-center gap-1">
          <span className={resultPill(pts[0], true)}>{pts[0]}</span>
          <span className={resultPill(pts[1], true)}>{pts[1]}</span>
        </span>
      ) : (
        <span className={`text-center text-caption font-semibold ${live ? "text-blunder" : "text-ink-soft"}`}>{live ? "live" : "vs"}</span>
      )}
      <span className="flex min-w-0 items-center gap-1.5">
        <Flag fed={b.fed} />
        <PlayerName name={b.name} title={b.title} strong={pts?.[1] === "1"} />
      </span>
    </button>
  );
}

function RoundHeading({ round, live, id }: { round: Round | undefined; live: boolean; id: string }) {
  return (
    <h2 id={id} className="flex items-center gap-2 text-h3">
      {round?.name ?? "This round"}
      {live ? (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-blunder-wash px-2 py-0.5 font-sans text-caption font-bold text-blunder">
          <Radio aria-hidden className="size-3.5" />
          Live now
        </span>
      ) : round?.finished ? (
        <span className="rounded-full bg-surface-sunk px-2 py-0.5 font-sans text-caption font-semibold text-ink">Finished</span>
      ) : null}
    </h2>
  );
}

/**
 * An event's home: its stream (or the place to paste one), the round being played with its pairings,
 * the top of the table and the latest news about it. Each part leads to its own tab.
 */
export function EventHome({
  tour,
  round,
  games,
  live,
  error,
  noRounds,
  date,
  onOpen,
  onTab,
}: {
  tour: { id: string; name: string };
  round: Round | undefined;
  games: RoundGame[] | null;
  live: boolean;
  error?: string | null;
  noRounds?: boolean;
  date: (at: number) => string;
  onOpen: (gameId: string) => void;
  onTab: (tab: "boards" | "standings" | "news" | "dashboard") => void;
}) {
  return (
    <div className="mt-5 grid items-start gap-x-10 gap-y-10 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
      <section aria-labelledby="home-stream" className="min-w-0">
        <h2 id="home-stream" className="text-h3">
          Stream
        </h2>
        <EventStream name={tour.name} tourId={tour.id} />
        <button type="button" onClick={() => onTab("dashboard")} className={`mt-2 ${more}`}>
          Watch with a board beside it
        </button>
      </section>
      <div className="flex min-w-0 flex-col gap-9">
        <section aria-labelledby="home-round">
          <RoundHeading round={round} live={live} id="home-round" />
          {error && !games ? (
            <p className="mt-2 text-small text-blunder">{error}</p>
          ) : noRounds ? (
            <p className="mt-2 text-small text-ink-soft">No rounds posted yet.</p>
          ) : !games ? (
            <div className="skeleton mt-3 h-32 w-full" />
          ) : games.length === 0 ? (
            <p className="mt-2 text-small text-ink-soft">No pairings yet.</p>
          ) : (
            <ul className="mt-2 border-t border-line">
              {games.slice(0, 8).map((g) => (
                <li key={g.id} className="border-b border-line">
                  <Pairing g={g} live={live && g.status === "*"} onOpen={() => onOpen(g.id)} />
                </li>
              ))}
            </ul>
          )}
          <button type="button" onClick={() => onTab("boards")} className={`mt-1 ${more}`}>
            {games && games.length > 8 ? `All ${games.length} boards` : "The boards"}
          </button>
        </section>
        <section aria-labelledby="home-table">
          <h2 id="home-table" className="text-h3">
            Standings
          </h2>
          <EventStandings tourId={tour.id} limit={5} />
          <button type="button" onClick={() => onTab("standings")} className={`mt-1 ${more}`}>
            The full table
          </button>
        </section>
        <section aria-labelledby="home-news">
          <h2 id="home-news" className="text-h3">
            News
          </h2>
          <EventNews name={tour.name} date={date} limit={2} />
        </section>
      </div>
    </div>
  );
}

/**
 * An event's dashboard: one board of the round beside the stream, with the round's pairings under the
 * stream. Another pairing is a press away.
 *
 * The board is not a thing of its own. It is the game screen in its small layout (the fourth of its
 * states: watching, not analysed, analysed, and this one beside a stream), drawn by the same
 * component, so it has the players and clocks, the result written over the board when the game is
 * over, moves of your own with the way back, the engine with lines to press, "Guess the next move",
 * and the same list of moves with their signs. What it leaves out is what you don't need while
 * following a stream: the opening explorer, the reference games and the summary.
 */
export function EventDashboard({
  tour,
  round,
  games,
  live,
  error,
  noRounds,
  chosen,
  onChoose,
  board,
}: {
  tour: { id: string; name: string };
  round: Round | undefined;
  games: RoundGame[] | null;
  live: boolean;
  error?: string | null;
  noRounds?: boolean;
  chosen: string | null;
  onChoose: (gameId: string) => void;
  /** The chosen game on the small board. */
  board: (g: RoundGame) => ReactNode;
}) {
  const list = games ?? [];
  const at = Math.max(0, list.findIndex((g) => g.id === chosen));
  const g = list[at];
  const step = "grid size-9 place-items-center rounded-control border border-line-strong text-ink-soft hover:text-ink disabled:opacity-40";
  return (
    <div className="mt-5 grid items-start gap-x-8 gap-y-8 lg:grid-cols-[minmax(0,30rem)_minmax(0,1fr)]">
      <section aria-label="Board" className="min-w-0">
        {error && !games ? (
          <p className="text-body text-blunder">{error}</p>
        ) : noRounds ? (
          <p className="text-body text-ink-soft">This event has no rounds yet.</p>
        ) : !games ? (
          <div className="skeleton aspect-square w-full" />
        ) : !g ? (
          <p className="text-body text-ink-soft">This round has no boards yet.</p>
        ) : (
          <>
            <div className="mb-2 flex items-center gap-2">
              <button type="button" aria-label="The board before" disabled={at === 0} onClick={() => onChoose(list[at - 1].id)} className={step}>
                <ChevronLeft aria-hidden className="size-4" />
              </button>
              <select aria-label="Which board" value={g.id} onChange={(e) => onChoose(e.target.value)} className="h-9 min-w-0 flex-1 rounded-control border border-line-strong bg-surface px-2 text-small">
                {list.map((x, i) => (
                  <option key={x.id} value={x.id}>
                    {i + 1}: {x.players[0].name} vs {x.players[1].name}
                  </option>
                ))}
              </select>
              <button type="button" aria-label="The next board" disabled={at >= list.length - 1} onClick={() => onChoose(list[at + 1].id)} className={step}>
                <ChevronRight aria-hidden className="size-4" />
              </button>
            </div>
            {board(g)}
          </>
        )}
      </section>
      <div className="flex min-w-0 flex-col gap-6">
        <EventStream name={tour.name} tourId={tour.id} />
        {list.length > 0 && (
          <section aria-labelledby="dash-round">
            <RoundHeading round={round} live={live} id="dash-round" />
            <ul className="mt-2 border-t border-line">
              {list.map((x) => (
                <li key={x.id} className="border-b border-line">
                  <Pairing g={x} live={live && x.status === "*"} chosen={x.id === g?.id} onOpen={() => onChoose(x.id)} />
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}
