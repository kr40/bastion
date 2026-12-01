"use client";

import { useEffect, useMemo, useState } from "react";
import { Why } from "@/components/ui/More";
import { type BracketMatch, type CrossCell, type ResultRound, bracket, crossTable, metCells, scoreText, teamTable } from "@/lib/watch/tables";
import { RESULT_FILL } from "@/components/ui/result-pill";
import { resultPill } from "./points";
import { Flag, PlayerName } from "./PlayerName";

/**
 * The tables of an event beyond its standings (Watch, an event's tabs): the crosstable (who scored
 * what against whom, round by round, and player against player in a small all-play-all), the tree of
 * a knockout, and the teams of a team event with their matches. All three are worked out from the
 * same reading of the event's rounds, asked for once and shared between the tabs.
 */

type Data = { format: string | null; rounds: ResultRound[] | null };
const asked = new Map<string, { at: number; data: Promise<Data | null> }>();

function useEventResults(tourId: string): ResultRound[] | null | "failed" {
  const [rounds, setRounds] = useState<ResultRound[] | null | "failed">(null);
  useEffect(() => {
    let live = true;
    const have = asked.get(tourId);
    // One reading serves every tab; it is asked for again after half a minute, as results come in.
    const fresh = have && Date.now() - have.at < 30_000 ? have : { at: Date.now(), data: fetch(`/api/watch?results=${encodeURIComponent(tourId)}`).then((r) => (r.ok ? (r.json() as Promise<Data>) : null), () => null) };
    asked.set(tourId, fresh);
    void fresh.data.then((d) => live && setRounds(d?.rounds ?? "failed"));
    return () => {
      live = false;
    };
  }, [tourId]);
  return rounds;
}

const pointText = (n: number | null) => (n === null ? "•" : scoreText(n));

/** A game's result as the point of one side: green for a win, red for a loss. A press opens the game. */
function Point({ cell, onOpen }: { cell: CrossCell; onOpen: (roundId: string, gameId: string) => void }) {
  return (
    <button type="button" onClick={() => onOpen(cell.roundId, cell.gameId)} title={`${cell.colour === "white" ? "With White" : "With Black"}${cell.points === null ? ", being played" : ""}. Open the game`} className={`${resultPill(cell.points)} hover:brightness-110`}>
      {pointText(cell.points)}
    </button>
  );
}

/** The side a player had, as crosstables have always written it: a small w or b. */
const side = (c: CrossCell) => (c.colour === "white" ? "w" : "b");

const waiting = <div className="skeleton mt-5 h-72 w-full max-w-[64rem]" />;
const nothing = (words: string) => <p className="mt-5 max-w-[60ch] text-body text-ink-soft">{words}</p>;
const legend = "A green point is a win, a red one a loss, and a dot is a game still being played. The small letter is the side the player had, w for White and b for Black. Press a point to open its game.";

/** The crosstable: every player's result in every round, and in a small all-play-all, player against player. */
export function EventCrosstable({ tourId, onOpen }: { tourId: string; onOpen: (roundId: string, gameId: string) => void }) {
  const rounds = useEventResults(tourId);
  const table = useMemo(() => (Array.isArray(rounds) ? crossTable(rounds) : null), [rounds]);
  const [view, setView] = useState<"pairs" | "rounds" | null>(null);
  if (rounds === null) return waiting;
  if (rounds === "failed" || !table || table.rows.length === 0) return nothing("This event has no results to put in a table yet.");
  const shown = view ?? (table.allPlayAll ? "pairs" : "rounds");
  const th = "border-b border-line bg-surface px-2 py-1.5 text-caption font-semibold text-ink-soft";
  const td = "border-b border-line px-2 py-1.5";
  const who = (i: number) => {
    const r = table.rows[i];
    return (
      <>
        <td className={`${td} chess-mono w-8 text-right text-ink-soft`}>{i + 1}</td>
        <td className={`${td} sticky left-0 z-[1] max-w-[15rem] bg-paper`}>
          <span className="flex min-w-0 items-center gap-2">
            <Flag fed={r.player.fed} />
            <PlayerName name={r.player.name} title={r.player.title} />
          </span>
        </td>
        <td className={`${td} chess-mono text-right text-ink-soft`}>{r.player.rating ?? ""}</td>
      </>
    );
  };
  const total = (i: number) => (
    <td className={`${td} text-right`}>
      <span className="tabular rounded-[4px] bg-surface-sunk px-1.5 py-0.5 font-bold text-ink">{scoreText(table.rows[i].score)}</span>
      <span className="chess-mono ml-1 text-caption text-ink-faint">/{table.rows[i].played}</span>
    </td>
  );
  return (
    <div className="mt-5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        {table.allPlayAll && (
          <div role="radiogroup" aria-label="How the table is drawn" className="inline-flex rounded-control border border-line bg-surface-sunk p-0.5">
            {(
              [
                ["pairs", "Player against player"],
                ["rounds", "Round by round"],
              ] as const
            ).map(([k, label]) => (
              <button key={k} type="button" role="radio" aria-checked={shown === k} onClick={() => setView(k)} className={`inline-flex h-9 items-center rounded-[5px] px-3 text-small font-semibold transition-colors ${shown === k ? "border border-line-strong/80 bg-surface text-ink shadow-[var(--shadow-xs)]" : "border border-transparent text-ink-soft hover:text-ink"}`}>
                {label}
              </button>
            ))}
          </div>
        )}
        <span className="text-small text-ink-soft">
          {table.rows.length} players, {table.rounds.length} {table.rounds.length === 1 ? "round" : "rounds"}
        </span>
        <Why label="How to read the crosstable">
          {legend} {shown === "rounds" ? "The number after the letter is the place of the opponent in this table: w12 is White against the twelfth." : "Read along a player\u2019s row: each column is the opponent with that place."} Players are in order of their points; this is not the event&apos;s official order where it breaks ties its own way (see Standings).
        </Why>
      </div>
      {/* The table scrolls inside its own frame when an event has many rounds; the page itself never does. */}
      <div className="mt-3 max-w-full overflow-x-auto rounded-panel border border-line bg-surface">
        <table className="w-full border-collapse text-small">
          <thead>
            <tr>
              <th scope="col" className={`${th} w-8 text-right`}>
                #
              </th>
              <th scope="col" className={`${th} sticky left-0 z-[2] text-left`}>
                Player
              </th>
              <th scope="col" className={`${th} text-right`}>
                Rating
              </th>
              {shown === "rounds"
                ? table.rounds.map((r, i) => (
                    <th key={r.id} scope="col" title={r.name} className={`${th} chess-mono text-center`}>
                      {i + 1}
                    </th>
                  ))
                : table.rows.map((r, i) => (
                    <th key={r.player.name} scope="col" title={r.player.name} className={`${th} chess-mono text-center`}>
                      {i + 1}
                    </th>
                  ))}
              <th scope="col" className={`${th} text-right`}>
                Points
              </th>
            </tr>
          </thead>
          <tbody>
            {table.rows.map((row, i) => (
              <tr key={row.player.name} className="hover:bg-surface">
                {who(i)}
                {shown === "rounds"
                  ? row.rounds.map((cells, k) => (
                      <td key={k} className={`${td} whitespace-nowrap text-center`}>
                        <span className="inline-flex items-center gap-1">
                          {cells.map((c) => (
                            <span key={c.gameId} className="inline-flex items-center gap-0.5">
                              <Point cell={c} onOpen={onOpen} />
                              <span className="chess-mono w-7 text-left text-[0.6875rem] text-ink-soft">
                                {side(c)}
                                {c.opponent + 1}
                              </span>
                            </span>
                          ))}
                        </span>
                      </td>
                    ))
                  : table.rows.map((_, j) => (
                      <td key={j} className={`${td} text-center ${i === j ? "bg-surface-sunk" : ""}`}>
                        <span className="inline-flex items-center gap-0.5">
                          {i !== j &&
                            metCells(table, i, j).map((c) => (
                              <span key={c.gameId} className="inline-flex items-center gap-0.5">
                                <Point cell={c} onOpen={onOpen} />
                                <span className="chess-mono text-[0.6875rem] text-ink-soft">{side(c)}</span>
                              </span>
                            ))}
                        </span>
                      </td>
                    ))}
                {total(i)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Side({ m, side, onOpen }: { m: BracketMatch; side: "a" | "b"; onOpen: (roundId: string, gameId: string) => void }) {
  const p = m[side];
  const won = m.winner === side;
  return (
    <div className={`flex h-11 items-center gap-2.5 px-3 text-body ${m.winner && !won ? "text-ink-soft" : ""}`}>
      <Flag fed={p.fed} />
      <PlayerName name={p.name} title={p.title} strong={won} />
      <span className="ml-auto flex shrink-0 items-center gap-0.5">
        {m.games.map((g) => {
          const white = (side === "a") === g.aWhite;
          const pts = g.points ? g.points[white ? 0 : 1] : null;
          return <Point key={g.gameId} cell={{ opponent: 0, colour: white ? "white" : "black", points: pts, roundId: g.roundId, gameId: g.gameId }} onOpen={onOpen} />;
        })}
      </span>
      {/* The match's score: the figure that says who went through, so it is the one that stands out. */}
      <span className={`tabular grid h-6 w-9 shrink-0 place-items-center rounded-[4px] text-[1rem] leading-none font-bold text-paper ${RESULT_FILL[won ? "won" : m.winner ? "lost" : "drawn"]}`}>{scoreText(side === "a" ? m.aPoints : m.bPoints)}</span>
    </div>
  );
}

/** The tree of a knockout: a column a stage, each match beside the two that fed it. */
export function EventBracket({ tourId, onOpen }: { tourId: string; onOpen: (roundId: string, gameId: string) => void }) {
  const rounds = useEventResults(tourId);
  const stages = useMemo(() => (Array.isArray(rounds) ? bracket(rounds) : null), [rounds]);
  if (rounds === null) return waiting;
  if (rounds === "failed" || !stages) return nothing("The rounds of this event don't make a knockout tree (or none has been played yet). The crosstable has every result.");
  return (
    <div className="mt-5">
      <p className="flex flex-wrap items-center gap-2 text-small text-ink-soft">
        {stages.length} stages. The green score is the player who went through.
        <Why label="How to read the tree">{legend} A match level on points is decided by its tie-break games, which are counted in the score.</Why>
      </p>
      <div className="mt-3 max-w-full overflow-x-auto pb-2">
        <div className="flex min-w-max items-stretch gap-8">
          {stages.map((s, i) => {
            const next = stages[i + 1];
            // Where a stage has twice the matches of the next, they are taken two at a time: each two feed one match, and a
            // line down their side joins them to it. (Otherwise, as with a match for third place, each stands alone.)
            const paired = !!next && s.matches.length === next.matches.length * 2;
            const groups = paired ? Array.from({ length: next.matches.length }, (_, k) => s.matches.slice(k * 2, k * 2 + 2)) : s.matches.map((m) => [m]);
            return (
              <section key={s.name} aria-label={s.name} className="flex w-[22rem] flex-col">
                <h2 className="text-body font-semibold">{s.name}</h2>
                <div className="mt-2 flex flex-1 flex-col">
                  {groups.map((group, k) => (
                    <ol
                      key={k}
                      // The two matches sit a quarter and three quarters of the way down their share of the column, so the line
                      // between them runs from one quarter to the other, and its middle is level with the match they feed.
                      className={`relative flex flex-1 flex-col justify-around gap-3 py-1.5 ${paired ? "after:absolute after:-right-4 after:bottom-1/4 after:top-1/4 after:w-px after:bg-line-strong" : ""}`}
                    >
                      {group.map((m) => (
                        <li
                          key={`${m.a.name}${m.b.name}`}
                          // A short line to the stage before and to the stage after.
                          className={`relative rounded-panel border border-line bg-surface ${i > 0 ? "before:absolute before:-left-4 before:top-1/2 before:h-px before:w-4 before:bg-line-strong" : ""} ${next ? "after:absolute after:-right-4 after:top-1/2 after:h-px after:w-4 after:bg-line-strong" : ""}`}
                        >
                          <Side m={m} side="a" onOpen={onOpen} />
                          <div className="border-t border-line" />
                          <Side m={m} side="b" onOpen={onOpen} />
                        </li>
                      ))}
                    </ol>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/** A team event: the teams in order, and each round's matches with their scores. */
export function EventTeams({ tourId }: { tourId: string }) {
  const rounds = useEventResults(tourId);
  const t = useMemo(() => (Array.isArray(rounds) ? teamTable(rounds) : null), [rounds]);
  if (rounds === null) return waiting;
  if (rounds === "failed" || !t) return nothing("The broadcast doesn't name the teams of this event's players.");
  const th = "border-b border-line bg-surface-sunk/60 py-2 text-caption font-semibold text-ink-soft";
  const td = "py-2";
  const byRound = [...new Set(t.matches.map((m) => m.roundId))].map((id) => t.matches.filter((m) => m.roundId === id));
  return (
    <div className="mt-5 grid max-w-[72rem] items-start gap-x-10 gap-y-8 lg:grid-cols-2">
      <section aria-labelledby="teams-table">
        <h2 id="teams-table" className="flex flex-wrap items-center gap-2 text-h3">
          Teams
          <Why label="How the teams are ranked">By match points (two for a match won, one for a match drawn), then by board points, the points of all their players. A match counts once every board of it is finished. An event may break ties its own way; its organizer&apos;s table is the official one.</Why>
        </h2>
        <div className="mt-3 overflow-hidden rounded-panel border border-line bg-surface">
          <table className="w-full text-small">
            <thead>
              <tr>
                <th scope="col" className={`${th} w-10 pl-3.5 text-left`}>
                  #
                </th>
                <th scope="col" className={`${th} text-left`}>
                  Team
                </th>
                <th scope="col" className={`${th} w-24 text-right`} title="Matches won, drawn and lost">
                  W D L
                </th>
                <th scope="col" className={`${th} w-20 text-right`}>
                  Boards
                </th>
                <th scope="col" className={`${th} w-24 pr-3.5 text-right`}>
                  Match pts
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {t.teams.map((x, i) => (
                <tr key={x.team} className="transition-colors hover:bg-surface-sunk">
                  <td className={`${td} chess-mono pl-3.5 text-ink-soft`}>{i + 1}</td>
                  <td className={`${td} font-semibold`}>{x.team}</td>
                  <td className={`${td} chess-mono whitespace-nowrap text-right text-ink-soft`}>
                    {x.won} {x.drawn} {x.lost}
                  </td>
                  <td className={`${td} tabular text-right`}>{scoreText(x.boardPoints)}</td>
                  <td className={`${td} pr-3.5 text-right`}>
                    <span className="chess-mono rounded-[4px] bg-surface-sunk px-1.5 py-0.5 font-bold text-ink">{x.matchPoints}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <section aria-labelledby="teams-matches">
        <h2 id="teams-matches" className="text-h3">
          Matches
        </h2>
        <div className="mt-2 flex flex-col gap-4">
          {byRound.map((list) => (
            <div key={list[0].roundId}>
              <h3 className="font-sans text-small font-semibold text-ink-soft">{list[0].round}</h3>
              <ol className="mt-1 overflow-hidden rounded-panel border border-line">
                {list.map((m, i) => {
                  const over = m.done === m.boards;
                  return (
                    <li key={`${m.a}${m.b}`} className={`grid grid-cols-[minmax(0,1fr)_5.5rem_minmax(0,1fr)] items-center gap-x-3 px-3 py-2 text-small ${i % 2 ? "bg-surface" : ""}`}>
                      <span className={`min-w-0 truncate text-right ${over && m.aPoints > m.bPoints ? "font-bold" : over && m.aPoints < m.bPoints ? "text-ink-soft" : ""}`}>{m.a}</span>
                      <span className="tabular text-center font-bold" title={over ? undefined : `${m.done} of ${m.boards} boards finished`}>
                        {scoreText(m.aPoints)}
                        <span className="mx-1 font-normal text-ink-faint">:</span>
                        {scoreText(m.bPoints)}
                        {!over && <span className="ml-1 text-caption font-normal text-ink-faint">({m.done}/{m.boards})</span>}
                      </span>
                      <span className={`min-w-0 truncate ${over && m.bPoints > m.aPoints ? "font-bold" : over && m.bPoints < m.aPoints ? "text-ink-soft" : ""}`}>{m.b}</span>
                    </li>
                  );
                })}
              </ol>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
