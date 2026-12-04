"use client";

import { Radio } from "lucide-react";
import { useRouter } from "next/navigation";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { EvalBar } from "@/components/board/EvalBar";
import { MiniBoard } from "@/components/board/MiniBoard";
import { formatScore } from "@/lib/engine/uci";
import { useFidePlayer } from "@/components/board/useFidePlayer";
import { GameView, type GamePlayer } from "@/components/game/GameView";
import { EventDashboard, EventHome } from "@/components/watch/EventHome";
import { EventNews, EventSchedule, EventStandings } from "@/components/watch/EventTables";
import { timeOfDay } from "@/lib/region";
import { START_FEN, replaySan } from "@/lib/chess/position";
import type { Color } from "@/lib/chess/types";
import { resultOverlay } from "@/lib/games/result";
import type { BoardPlayer, GameMoves, Round, RoundGame } from "@/server/watch";
import { SIDE } from "./points";
import { EventBracket, EventCrosstable, EventTeams } from "./EventResults";
import { Button } from "@/components/ui/Button";
import { Flag, PlayerName } from "./PlayerName";

/** A clock given in hundredths of a second, as "1:32:05" or "4:07"; with `tenths`, the last ten seconds as "0:07.3". */
function clockText(c: number | null, tenths = false): string | null {
  if (c === null) return null;
  if (tenths && c < 1000) return `0:0${(Math.max(0, c) / 100).toFixed(1)}`;
  const s = Math.max(0, Math.floor(c / 100));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}

/**
 * A clock that runs. The broadcast gives the time a player had after their last move and how long
 * the side to move had been thinking when the boards were read; from then it is counted down here,
 * second by second, until the next reading. Without that thinking time the clock is shown as given.
 */
function RunningClock({ clock, thinkTime, readAt, running }: { clock: number | null; thinkTime: number | null; readAt: number; running: boolean }) {
  const ticking = running && clock !== null && thinkTime !== null;
  const [now, setNow] = useState(0);
  // What is left as far as this device can tell: the last reading, less the time since.
  const left = ticking && now ? clock - (thinkTime + Math.max(0, (now - readAt) / 1000)) * 100 : clock;
  // In the last ten seconds the clock is counted in tenths, so it is read again ten times a second.
  const fast = ticking && left !== null && left < 1100;
  useEffect(() => {
    if (!ticking) return;
    const t = setInterval(() => setNow(Date.now()), fast ? 100 : 1000);
    return () => clearInterval(t);
  }, [ticking, fast]);
  if (clock === null) return null;
  if (!ticking) return <>{clockText(clock)}</>;
  return <>{clockText(left, true)}</>;
}

/** Whose move it is in a position. */
const turnOf = (fen: string): Color => (fen.split(" ")[1] === "b" ? "black" : "white");

const who = (p: BoardPlayer) => `${p.title ? `${p.title} ` : ""}${p.name}`;

/**
 * A round of a broadcast tournament (PLAN-6, Watch): every board as it stands, asked for again every
 * few seconds while the round is being played; choose a board and the game is on the app's own board,
 * with the players' clocks and every move to step through.
 */
const VIEWS = ["home", "boards", "schedule", "standings", "crosstable", "bracket", "teams", "dashboard", "news"] as const;
type View = (typeof VIEWS)[number];

export function WatchRound({ tour, rounds, startRound, startGame, header, timeZone, clock, startRoundAsked = false, startView = null }: { /** The tab the address names (?tab=): the one that was open when the page was last on screen. */ startView?: string | null; tour: { id: string; name: string; /** What the broadcast calls the event's format ("8-player Knockout"), and whether it is a team event: they decide which tables it has. */ format?: string | null; teams?: boolean }; rounds: Round[]; startRound: string | null; startGame: string | null; header: ReactNode; timeZone?: string; clock?: "12" | "24"; /** The address named a round: open on its boards. */ startRoundAsked?: boolean }) {
  // The event's three views: the boards of a round, every round with its results, and the table.
  // An event opens on its home; a link to one of its boards (?round=) opens on the boards. The tab that is open is
  // written in the address, so reloading the page comes back to it (it used to come back to Boards, whatever was open).
  const [view, setView] = useState<View>((VIEWS as readonly string[]).includes(startView ?? "") ? (startView as View) : startRoundAsked ? "boards" : "home");
  // The tabs are known from the first paint (the format is the broadcast's own word for it), so none appears later and moves the others.
  const knockout = /knock|elimination|bracket/i.test(tour.format ?? "");
  const open = (r: string, g: string) => {
    if (r !== roundId) setGames(null);
    setRoundId(r);
    setGameId(g);
    setView("boards");
  };
  // The board shown on the dashboard.
  const [dashGame, setDashGame] = useState<string | null>(null);
  const when = (at: number) => new Date(at).toLocaleString("en-GB", { timeZone, day: "numeric", month: "short", ...timeOfDay({ clock }) });
  const [roundId, setRoundId] = useState(startRound ?? rounds.at(-1)?.id ?? "");
  const [games, setGames] = useState<RoundGame[] | null>(null);
  const [live, setLive] = useState(false);
  /** When the boards on screen were read from the broadcast, by this device's clock. */
  const [readAt, setReadAt] = useState(0);
  const [gameId, setGameId] = useState<string | null>(startGame);
  const [error, setError] = useState<string | null>(null);
  // How each board being played stands, by game: the engine's quick look, for the bar beside the small board. The last
  // answer for a game is kept until the next one comes, so a bar never blinks out between moves.
  const [evals, setEvals] = useState<Record<string, { cp: number | null; mate: number | null; whiteWin: number }>>({});
  const askingEvals = useRef(false);

  const load = useCallback(async () => {
    if (!roundId) return;
    try {
      const res = await fetch(`/api/watch?round=${encodeURIComponent(roundId)}`);
      const j = (await res.json().catch(() => ({}))) as { round?: Round; games?: RoundGame[]; age?: number; error?: string };
      if (!res.ok || j.error || !j.games || !j.round) return setError(j.error ?? "Couldn't read this round from the broadcast.");
      setError(null);
      setReadAt(Date.now() - (j.age ?? 0));
      setGames(j.games);
      setLive(j.round.ongoing);
    } catch {
      setError("Couldn't reach the app's server.");
    }
  }, [roundId]);

  useEffect(() => {
    const first = setTimeout(() => void load(), 0);
    // A round being played moves every few seconds; a finished one is asked about rarely.
    const again = setInterval(() => void load(), live ? 6000 : 60_000);
    return () => {
      clearTimeout(first);
      clearInterval(again);
    };
  }, [load, live]);

  // Asked again each time the boards are read, and only while the boards are what is on screen.
  useEffect(() => {
    if (view !== "boards" || gameId || !roundId || askingEvals.current || !games?.some((x) => x.status === "*" && !!x.fen)) return;
    askingEvals.current = true;
    void fetch(`/api/watch?round=${roundId}&evals=1`)
      .then((r) => r.json())
      .then((j: { evals?: Record<string, { cp: number | null; mate: number | null; whiteWin: number }> }) => {
        if (j.evals && Object.keys(j.evals).length > 0) setEvals((was) => ({ ...was, ...j.evals }));
      })
      .catch(() => null)
      .finally(() => {
        askingEvals.current = false;
      });
  }, [games, roundId, view, gameId]);

  // The address follows what is open, so a board can be linked to and "back" works.
  useEffect(() => {
    const q = new URLSearchParams();
    if (roundId) q.set("round", roundId);
    if (gameId) q.set("game", gameId);
    q.set("tab", view);
    window.history.replaceState(null, "", `?${q}`);
  }, [roundId, gameId, view]);

  const round = rounds.find((r) => r.id === roundId);
  const game = games?.find((g) => g.id === gameId) ?? null;
  // A game that is over is not a live board any more: it opens on the analysis board, with "back" returning here
  // (PLAN-8, step 7). A game being played stays on this screen, and so does one that ends while it is being watched.
  const router = useRouter();
  const [openedLive, setOpenedLive] = useState<string | null>(null);
  const over = !!game && game.status !== "*";
  if (game && gameId && !over && openedLive !== gameId) setOpenedLive(gameId);
  // In two steps: first this page lets go of the game (its address then names the round and the tab only), and only
  // then is the analysis board opened. Done at once, the change to this page's address cancelled the way out.
  const [leaveTo, setLeaveTo] = useState<string | null>(null);
  useEffect(() => {
    if (!game || !gameId || !over || openedLive === gameId) return;
    const q = new URLSearchParams({ round: roundId, tab: view });
    const to = `/analysis?b=${roundId}-${gameId}&from=${encodeURIComponent(`${window.location.pathname}?${q}`)}`;
    const t = setTimeout(() => {
      setLeaveTo(to);
      setGameId(null);
    }, 0);
    return () => clearTimeout(t);
  }, [game, gameId, over, openedLive, roundId, view]);
  useEffect(() => {
    if (!leaveTo || gameId) return;
    router.push(leaveTo);
    const t = setTimeout(() => setLeaveTo(null), 0);
    return () => clearTimeout(t);
  }, [leaveTo, gameId, router]);
  if (gameId && game && (!over || openedLive === gameId)) return <WatchGame tour={tour} roundId={roundId} roundName={round?.name ?? "Round"} game={game} live={live && game.status === "*"} readAt={readAt} onBack={() => setGameId(null)} />;

  return (
    <div className="page">
      {header}
      <div role="tablist" aria-label="This event" className="mt-5 inline-flex max-w-full flex-wrap rounded-control border border-line bg-surface-sunk p-0.5">
        {(
          [
            ["home", "Home"],
            ["boards", "Boards"],
            ["schedule", "Schedule and results"],
            ["standings", "Standings"],
            // Who scored what against whom; the tree of a knockout; the teams of a team event.
            ["crosstable", "Crosstable"],
            ...(knockout ? ([["bracket", "Bracket"]] as const) : []),
            ...(tour.teams ? ([["teams", "Teams"]] as const) : []),
            ["dashboard", "Dashboard"],
            ["news", "News"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={view === id}
            onClick={() => setView(id)}
            className={`inline-flex h-9 items-center whitespace-nowrap rounded-[5px] px-2.5 text-caption font-semibold transition-colors xl:px-3 xl:text-small ${view === id ? "border border-line-strong/80 bg-surface text-ink shadow-[var(--shadow-xs)]" : "border border-transparent text-ink-soft hover:text-ink"}`}
          >
            {label}
          </button>
        ))}
      </div>
      {view === "schedule" && (
        <EventSchedule rounds={rounds} when={when} onOpen={open} />
      )}
      {view === "standings" && <EventStandings tourId={tour.id} />}
      {view === "crosstable" && <EventCrosstable tourId={tour.id} onOpen={open} />}
      {view === "bracket" && <EventBracket tourId={tour.id} onOpen={open} />}
      {view === "teams" && <EventTeams tourId={tour.id} />}
      {view === "home" && (
        <EventHome tour={tour} round={round} games={games} live={live} error={error} noRounds={rounds.length === 0} date={(at) => new Date(at).toLocaleDateString("en-GB", { timeZone, day: "numeric", month: "short" })} onOpen={setGameId} onTab={setView} />
      )}
      {view === "dashboard" && (
        <EventDashboard
          tour={tour}
          round={round}
          games={games}
          live={live}
          error={error}
          noRounds={rounds.length === 0}
          chosen={dashGame}
          onChoose={setDashGame}
          board={(g) => <WatchGame lite tour={tour} roundId={roundId} roundName={round?.name ?? "Round"} game={g} live={live && g.status === "*"} readAt={readAt} onBack={() => setGameId(null)} onOpen={() => setGameId(g.id)} />}
        />
      )}
      {view === "news" && <EventNews name={tour.name} date={(at) => new Date(at).toLocaleDateString("en-GB", { timeZone, day: "numeric", month: "short" })} />}
      {view === "boards" && (
        <>
      <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2">
        <label className="flex items-center gap-2 text-small">
          <span className="text-ink-soft">Round</span>
          <select
            value={roundId}
            onChange={(e) => {
              setGames(null);
              setGameId(null);
              setRoundId(e.target.value);
            }}
            className="h-10 rounded-control border border-line-strong bg-surface px-2 text-small"
          >
            {rounds.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
        </label>
        {live && (
          <span className="inline-flex items-center gap-1.5 text-small font-semibold text-blunder">
            <Radio aria-hidden className="size-4" />
            Being played now
          </span>
        )}
        {games && <span className="tabular text-small text-ink-soft">{games.length} boards</span>}
      </div>
      {error && <p className="mt-4 text-small text-blunder">{error}</p>}
      {rounds.length === 0 ? (
        <p className="mt-5 text-body text-ink-soft">This event has no rounds yet.</p>
      ) : !games && !error ? (
        <div className="skeleton mt-5 h-72 w-full" />
      ) : null}
      {games && games.length === 0 && <p className="mt-5 text-body text-ink-soft">This round has no boards yet.</p>}
      {games && games.length > 0 && (
        <ul className="mt-5 grid grid-cols-1 gap-x-5 gap-y-6 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
          {games.map((g) => {
            const [white, black] = g.players;
            const over = resultOverlay(g.status, { white: white.name, black: black.name });
            // The winner's strip is tinted green, with a green line on the side that touches the board: who won is seen
            // before the result is read. (Drawn inside the strip, so no row changes height.)
            const winner = g.status === "1-0" ? "white" : g.status === "0-1" ? "black" : null;
            const row = (p: BoardPlayer, colour: Color) => (
              <span className={`-mx-1 flex h-7 items-center gap-2 rounded-[4px] px-1 text-small ${winner === colour ? `bg-[color-mix(in_srgb,var(--good)_16%,transparent)] ${colour === "black" ? "shadow-[inset_0_-2px_0_var(--good)]" : "shadow-[inset_0_2px_0_var(--good)]"}` : ""}`}>
                <Flag fed={p.fed} />
                <PlayerName name={p.name} title={p.title} className="flex-1 font-semibold" />
                {/* The clock says the colour, as on a game's own page: white for White, black for Black. While the game is played
                    the side to move is bright and the other dimmed; when it is over both stay as they stopped. Where the broadcast
                    gives no time for a player the pill is still there, with a dash: it is what says which side they had. */}
                <span className={`chess-mono min-w-[3.5rem] shrink-0 rounded-[4px] px-1.5 py-0.5 text-center text-caption font-bold ${SIDE[colour]} ${g.status !== "*" || (!!g.fen && turnOf(g.fen) === colour) ? "" : "opacity-60"}`} title={p.clock === null ? "The broadcast gives no clock for this player" : undefined}>
                  {p.clock !== null ? <RunningClock clock={p.clock} thinkTime={g.thinkTime} readAt={readAt} running={live && g.status === "*" && !!g.fen && turnOf(g.fen) === colour} /> : "\u2013"}
                </span>
              </span>
            );
            return (
              <li key={g.id}>
                <button type="button" onClick={() => setGameId(g.id)} className="group block w-full text-left" title="Open this game">
                  {row(black, "black")}
                  <span className="my-1.5 flex gap-1.5 group-hover:opacity-90">
                    {/* How the game stands, at a glance: the same bar the big board has, from the engine's quick look. Its
                        place is kept on every board (finished, or not looked at yet), so the boards are all one size. */}
                    {g.status === "*" && evals[g.id] ? (
                      <EvalBar small whiteWin={evals[g.id].whiteWin} orientation="white" text={formatScore(evals[g.id])} />
                    ) : (
                      <span aria-hidden className="block w-6 shrink-0 rounded-[3px] bg-surface-sunk sm:w-7" />
                    )}
                    <span className="relative block min-w-0 flex-1">
                    <MiniBoard fen={g.fen || START_FEN} className="w-full" label={`${who(white)} vs ${who(black)}${over ? `, ${over.words}` : ""}`} />
                    {over && (
                      <span className="pointer-events-none absolute inset-0 grid place-items-center bg-[color-mix(in_srgb,var(--paper)_38%,transparent)]">
                        <span className="max-w-[86%] rounded-panel bg-[color-mix(in_srgb,var(--paper)_86%,transparent)] px-4 py-2 text-center">
                          <span className="tabular block font-display text-h3 leading-none text-ink">{over.score}</span>
                          <span className="mt-1 block truncate text-caption font-semibold text-ink">{over.words}</span>
                        </span>
                      </span>
                    )}
                    </span>
                  </span>
                  {row(white, "white")}
                </button>
              </li>
            );
          })}
        </ul>
      )}
        </>
      )}
    </div>
  );
}

/** Whether these moves end in the position the summary of the round shows (the pieces only: the counters can differ). */
function sameBoard(sans: string[], fen: string) {
  try {
    const last = sans.length ? replaySan(START_FEN, sans).at(-1)!.fen : START_FEN;
    return last.split(" ")[0] === fen.split(" ")[0];
  } catch {
    return true;
  }
}

/** A board of a broadcast round on the game screen every game has: its moves and clocks are read again as they are played. */
function WatchGame({ tour, roundId, roundName, game, live, readAt, onBack, lite = false, onOpen }: { tour: { id: string; name: string }; roundId: string; roundName: string; game: RoundGame; live: boolean; readAt: number; onBack: () => void; /** The small layout, on the event's dashboard: the board and what goes with it, without the page around it. */ lite?: boolean; /** In the small layout: open this game on its own screen. */ onOpen?: () => void }) {
  const router = useRouter();
  const [moves, setMoves] = useState<GameMoves | null>(null);

  const load = useCallback(
    async (fresh: boolean) => {
      try {
        const res = await fetch(`/api/watch?round=${roundId}&game=${game.id}${fresh ? "&fresh=1" : ""}`);
        const j = (await res.json()) as GameMoves | { error: string };
        if ("error" in j) return null;
        setMoves(j);
        return j;
      } catch {
        return null;
      }
    },
    [roundId, game.id],
  );

  // The board's own summary changes when a move is played: that is when the moves are read again. The moves come
  // from a second answer of the broadcast, which can still be a move behind; a board that is behind asks again
  // every two seconds until it has the position the summary shows (it used to stay a move behind until the next move).
  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const read = async (tries: number) => {
      const j = await load(tries > 0);
      if (stopped || !game.fen || tries >= 15) return;
      if (!j || !sameBoard(j.moves, game.fen)) timer = setTimeout(() => void read(tries + 1), 2000);
    };
    timer = setTimeout(() => void read(0), 0);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [load, game.fen]);

  const [white, black] = game.players;
  // The same face as on the player's own page where they have one; otherwise the broadcast's photograph.
  const faces = { white: useFidePlayer(white.name), black: useFidePlayer(black.name) };
  const player = (p: BoardPlayer, c: Color): GamePlayer => ({
    name: p.name,
    title: p.title ?? faces[c]?.title,
    rating: p.rating,
    note: p.fed ?? faces[c]?.fed,
    avatar: faces[c]?.photo ?? p.photo,
    avatarCredit: faces[c]?.photo ? faces[c]?.photoCredit : p.photoCredit,
    href: `/games/players/${encodeURIComponent(p.name)}`,
  });
  const credits = [...new Set([white.photoCredit, black.photoCredit].filter(Boolean))].join(", ");

  return (
    <GameView
      key={game.id}
      back={{ onClick: onBack, label: `${roundName}: all boards` }}
      eyebrow={tour.name}
      players={{ white: player(white, "white"), black: player(black, "black") }}
      result={game.status}
      live={live}
      sans={moves?.moves ?? null}
      clocks={moves?.clocks}
      liveClock={(colour, running) => {
        const p = colour === "white" ? white : black;
        return p.clock === null ? null : <RunningClock clock={p.clock} thinkTime={game.thinkTime} readAt={readAt} running={live && running} />;
      }}
      opening={moves?.opening}
      about={{ event: roundName }}
      gradeFrom={`/api/watch?round=${roundId}&game=${game.id}&grade=1`}
      // The full review, as for a game of your own: the game is kept beside yours (as nobody's side) and analysed first.
      onReview={async () => {
        const res = await fetch("/api/watch", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ round: roundId, game: game.id }) });
        const j = (await res.json()) as { id?: string; error?: string };
        if (!j.id) return j.error ?? "That game couldn't be read.";
        // The review's "back" returns here, to this game.
        router.push(`/games/databases/mine/reviewed/${j.id}?from=${encodeURIComponent(`${window.location.pathname}${window.location.search}`)}`);
        return null;
      }}
      annotateHref={(ucis) => (ucis.length ? `/analysis?moves=${ucis.join(",")}` : "/analysis")}
      footnote={`From the Lichess broadcast of this event.${credits ? ` Photographs: ${credits}.` : ""}`}
      lite={lite}
      liteFooter={
        onOpen && (
          <Button variant="secondary" onClick={onOpen}>
            Open the game
          </Button>
        )
      }
    />
  );
}
