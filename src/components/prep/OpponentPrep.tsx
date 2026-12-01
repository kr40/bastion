"use client";

import { openSecondScreen } from "@/lib/second-screen";
import { Monitor, Search } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { MoveText } from "@/components/board/MoveText";
import { PrintButton } from "@/components/prep/PrintButton";
import { Button } from "@/components/ui/Button";
import { FIELD_LABEL } from "@/components/ui/Text";

interface MoveStat {
  uci: string;
  san: string;
  games: number;
  score: number;
}
interface Line {
  sans: string[];
  fen: string;
  games: number;
  theirScore: number;
}
interface Meeting {
  you: "white" | "black";
  sans: string[];
  status: "covered" | "gap" | "deviate" | "none";
  at: number | null;
  yours: string | null;
  fen: string;
}
interface Report {
  name: string;
  site: "lichess" | "chesscom" | "database";
  games: number;
  recent: { result: "win" | "draw" | "loss"; colour: "white" | "black"; opponent: string; date: string | null; opening: string | null; href: string | null }[];
  meetings: Meeting[];
  plan: { you: "white" | "black"; text: string; fen: string | null }[];
  asWhite: { firstMoves: MoveStat[]; lines: Line[] };
  asBlack: { vsE4: MoveStat[]; vsD4: MoveStat[]; lines: Line[] };
  weakSpots: { name: string; as: "white" | "black"; games: number; theirScore: number; fen: string }[];
}

function Moves({ title, list }: { title: string; list: MoveStat[] }) {
  const total = list.reduce((n, m) => n + m.games, 0);
  if (total === 0) return null;
  return (
    <div>
      <h4 className="text-small font-semibold text-ink-soft">{title}</h4>
      <ul className="mt-1">
        {list.map((m) => (
          <li key={m.uci} className="flex items-baseline gap-3 py-1 text-body">
            <span className="w-14 font-semibold">
              <MoveText san={m.san} />
            </span>
            <span className="tabular text-small text-ink-soft">
              {Math.round((m.games / total) * 100)}% of games, they score {m.score}%
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

const moveName = (i: number, san: string) => (i % 2 === 0 ? `${i / 2 + 1}.${san}` : `${Math.floor(i / 2) + 1}…${san}`);

function MeetingChip({ m }: { m: Meeting | undefined }) {
  if (!m || m.status === "none") return null;
  if (m.status === "covered") return <span className="rounded-full bg-good-wash px-2 py-0.5 text-caption font-semibold text-good">In your repertoire</span>;
  if (m.status === "deviate") return <span className="rounded-full bg-surface-sunk px-2 py-0.5 text-caption font-semibold text-ink-soft">You play {m.at !== null && m.yours ? moveName(m.at, m.yours) : "something else"} first</span>;
  return <span className="rounded-full bg-inaccuracy-wash px-2 py-0.5 text-caption font-semibold text-inaccuracy">Nothing prepared after {m.at !== null && m.at > 0 ? moveName(m.at - 1, m.sans[m.at - 1]) : "the start"}</span>;
}

function Lines({ list, you, meetings }: { list: Line[]; you: "white" | "black"; meetings: Meeting[] }) {
  if (list.length === 0) return <p className="text-small text-ink-soft">No line repeats often enough to prepare yet.</p>;
  return (
    <ol className="border-t border-line">
      {list.map((l) => (
        <li key={l.sans.join(" ")} className="border-b border-line">
          <Link
            href={`/learn/prep/board?side=${you}&fen=${encodeURIComponent(meetings.find((m) => m.you === you && m.sans.join(" ") === l.sans.join(" "))?.fen ?? l.fen)}`}
            className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-1 py-2.5 hover:bg-surface-sunk"
          >
            <span className="text-body">
              {l.sans.map((s, i) => (
                <span key={i} className="mr-1.5">
                  {i % 2 === 0 && <span className="text-ink-faint">{i / 2 + 1}.</span>}
                  <MoveText san={s} />
                </span>
              ))}
            </span>
            <span className="flex flex-wrap items-center gap-2">
              <MeetingChip m={meetings.find((m) => m.you === you && m.sans.join(" ") === l.sans.join(" "))} />
              <span className="tabular text-small text-ink-soft">
                {l.games} games, they score {l.theirScore}%
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ol>
  );
}

export function OpponentPrep() {
  const params = useSearchParams();
  const [site, setSite] = useState<"lichess" | "chesscom" | "database">(params.get("player") ? "database" : "lichess");
  const [user, setUser] = useState(params.get("player") ?? "");
  const [state, setState] = useState<{ kind: "idle" } | { kind: "busy" } | { kind: "error"; message: string } | { kind: "done"; r: Report }>({
    kind: "idle",
  });

  const run = async () => {
    setState({ kind: "busy" });
    try {
      const res = await fetch(site === "database" ? `/api/prep?player=${encodeURIComponent(user.trim())}` : `/api/prep?site=${site}&user=${encodeURIComponent(user.trim())}`);
      const j = (await res.json()) as Report & { error?: string };
      if (!res.ok) return setState({ kind: "error", message: j.error ?? "Couldn't scout that player." });
      setState({ kind: "done", r: j });
    } catch {
      setState({ kind: "error", message: "Couldn't reach the app's server." });
    }
  };
  const scout = (e: React.FormEvent) => {
    e.preventDefault();
    void run();
  };
  // Opened from a player's page (?player=): scout straight away.
  const started = useRef(false);
  useEffect(() => {
    if (!params.get("player")) return;
    const t = setTimeout(() => {
      if (started.current) return;
      started.current = true;
      void run();
    }, 0);
    return () => clearTimeout(t);
    // Runs once, for the player in the address.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div>
      <form onSubmit={scout} className="print-hide mt-6 flex flex-wrap items-end gap-3 rounded-panel border border-line-strong bg-surface p-5">
        <div>
          <label htmlFor="opp-site" className={`block ${FIELD_LABEL}`}>
            Site
          </label>
          <select
            id="opp-site"
            value={site}
            onChange={(e) => setSite(e.target.value as "lichess" | "chesscom" | "database")}
            className="mt-1.5 h-11 rounded-control border border-line-strong bg-paper px-3 text-body outline-none focus:border-brass"
          >
            <option value="lichess">Lichess</option>
            <option value="chesscom">Chess.com</option>
            <option value="database">My databases</option>
          </select>
        </div>
        <div className="min-w-0 flex-1">
          <label htmlFor="opp-user" className={`block ${FIELD_LABEL}`}>
            {site === "database" ? "Their name, as in your databases" : "Their username"}
          </label>
          <input
            id="opp-user"
            value={user}
            onChange={(e) => setUser(e.target.value)}
            autoCapitalize="off"
            spellCheck={false}
            placeholder={site === "database" ? "Carlsen, Magnus" : "username"}
            className="mt-1.5 h-11 w-full rounded-control border border-line-strong bg-paper px-3 text-body outline-none placeholder:text-ink-faint focus:border-brass"
          />
        </div>
        <Button type="submit" variant="primary" disabled={!user.trim() || state.kind === "busy"} icon={<Search aria-hidden className="size-4" />}>
          {state.kind === "busy" ? "Scouting…" : site === "database" ? "Look them up" : "Scout their games"}
        </Button>
      </form>
      <p className="print-hide mt-2 text-caption text-ink-faint">
        {site === "database" ? "Uses every game of theirs in your reference databases." : "Reads their last 50 public games. Nothing about them is saved."}
      </p>

      {state.kind === "error" && <p className="mt-6 text-body text-blunder">{state.message}</p>}
      {state.kind === "busy" && (
        <div className="mt-8 flex flex-col gap-3" aria-busy aria-label="Scouting">
          <div className="skeleton h-7 w-1/2" />
          <div className="skeleton h-24 w-full" />
          <div className="skeleton h-24 w-full" />
        </div>
      )}
      {state.kind === "done" && <ReportView r={state.r} />}
    </div>
  );
}

function ReportView({ r }: { r: Report }) {
  if (r.games === 0) return <p className="mt-8 text-body">No standard games found for {r.name}.</p>;
  return (
    <div className="mt-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-h2">{r.name}</h2>
          <p className="mt-1 text-small text-ink-soft">{r.site === "database" ? `From their ${r.games.toLocaleString("en-US")} games in your databases.` : `From their last ${r.games} games.`}</p>
        </div>
        <div className="print-hide flex gap-2">
          <Button variant="secondary" icon={<Monitor aria-hidden className="size-4" />} onClick={openSecondScreen}>
            Second screen
          </Button>
          <PrintButton />
        </div>
      </div>

      {r.plan.length > 0 && (
        <section className="mt-6 rounded-panel border border-brass bg-surface p-5">
          <h3 className="text-h3">Your plan</h3>
          <ul className="mt-2 flex flex-col gap-2">
            {r.plan.map((p, i) => (
              <li key={i} className="text-body">
                <span className="mr-2 rounded-full bg-surface-sunk px-2 py-0.5 text-caption font-semibold text-ink-soft">As {p.you === "white" ? "White" : "Black"}</span>
                {p.text}
                {p.fen && (
                  <Link href={`/learn/prep/board?side=${p.you}&fen=${encodeURIComponent(p.fen)}`} className="print-hide ml-2 text-small font-semibold text-brass-text hover:underline">
                    Prepare it
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {r.recent.length > 0 && (
        <section className="mt-6">
          <h3 className="text-h3">Recent form</h3>
          <p className="mt-1 flex flex-wrap gap-1" aria-label={`Latest results: ${r.recent.map((g) => g.result).join(", ")}`}>
            {r.recent.map((g, i) => (
              <span
                key={i}
                title={`${g.result === "win" ? "Won" : g.result === "loss" ? "Lost" : "Drew"} against ${g.opponent}${g.date ? ` on ${g.date}` : ""}`}
                className={`grid size-7 place-items-center rounded-[4px] text-caption font-semibold ${g.result === "win" ? "bg-good-wash text-good" : g.result === "loss" ? "bg-blunder-wash text-blunder" : "bg-surface-sunk text-ink-soft"}`}
              >
                {g.result === "win" ? "W" : g.result === "loss" ? "L" : "D"}
              </span>
            ))}
          </p>
          <ul className="mt-2 border-t border-line">
            {r.recent.slice(0, 6).map((g, i) => {
              const text = (
                <>
                  <span className="min-w-0 flex-1 truncate">
                    {g.result === "win" ? "Beat" : g.result === "loss" ? "Lost to" : "Drew with"} {g.opponent} <span className="text-ink-soft">as {g.colour === "white" ? "White" : "Black"}</span>
                  </span>
                  <span className="shrink-0 text-ink-soft">{[g.opening, g.date].filter(Boolean).join(", ")}</span>
                </>
              );
              return (
                <li key={i} className="border-b border-line">
                  {g.href ? (
                    <a href={g.href} target={g.href.startsWith("/") ? undefined : "_blank"} rel="noreferrer" className="flex gap-3 px-1 py-2 text-small hover:bg-surface-sunk">
                      {text}
                    </a>
                  ) : (
                    <span className="flex gap-3 px-1 py-2 text-small">{text}</span>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {r.weakSpots.length > 0 && (
        <section className="mt-6 rounded-panel border border-line bg-surface p-5">
          <h3 className="text-h3">Where they struggle</h3>
          <ul className="mt-2">
            {r.weakSpots.map((w) => (
              <li key={`${w.as}${w.name}`} className="flex flex-wrap items-baseline justify-between gap-3 border-b border-line py-2 last:border-0">
                <span className="text-body">
                  <span className="font-semibold">{w.name}</span>
                  <span className="text-ink-soft"> as {w.as === "white" ? "White" : "Black"}</span>
                </span>
                <Link
                  href={`/learn/prep/board?side=${w.as === "white" ? "black" : "white"}&fen=${encodeURIComponent(w.fen)}`}
                  className="tabular text-small text-ink-soft hover:text-brass-text"
                >
                  they score {w.theirScore}% in {w.games} games
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="mt-8 grid gap-10 md:grid-cols-2">
        <section>
          <h3 className="text-h3">When you&apos;re Black</h3>
          <p className="mt-1 text-small text-ink-soft">They have White. Their first moves and favorite lines:</p>
          <div className="mt-3">
            <Moves title="First move" list={r.asWhite.firstMoves} />
          </div>
          <div className="mt-4">
            <Lines list={r.asWhite.lines} you="black" meetings={r.meetings} />
          </div>
        </section>
        <section>
          <h3 className="text-h3">When you&apos;re White</h3>
          <p className="mt-1 text-small text-ink-soft">They have Black. How they answer your first move:</p>
          <div className="mt-3 flex flex-col gap-3">
            <Moves title="Against 1.e4" list={r.asBlack.vsE4} />
            <Moves title="Against 1.d4" list={r.asBlack.vsD4} />
          </div>
          <div className="mt-4">
            <Lines list={r.asBlack.lines} you="white" meetings={r.meetings} />
          </div>
        </section>
      </div>
      <p className="mt-8 max-w-[70ch] text-caption text-ink-soft">
        Fair play: looking at this during a live rated game on Chess.com or Lichess breaks their rules and can get an account closed. It&apos;s fine before the game, for study, and in daily (correspondence) games, where opening references are allowed.
      </p>
    </div>
  );
}
