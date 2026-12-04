"use client";

import { flagOf } from "@/lib/flags";
import { START_FEN, replaySan } from "@/lib/chess/position";
import { RunMove } from "@/components/board/RunMove";
import { Camera, ChevronRight, ExternalLink, Search, Users, X } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { LineChart } from "@/components/insights/LineChart";
import type { AccountOption } from "@/components/insights/AccountSwitch";
import { Button } from "@/components/ui/Button";
import { type Column, DataTable } from "@/components/ui/DataTable";
import { Dialog } from "@/components/ui/Dialog";
import { More } from "@/components/ui/More";
import { GROUP_HEAD } from "@/components/ui/Text";

interface Score {
  games: number;
  wins: number;
  draws: number;
  losses: number;
  score: number;
}
interface Line extends Score {
  moves: string[];
  fen: string;
  name?: string | null;
}
interface Page {
  found: boolean;
  name: string;
  title: string | null;
  fide: number | null;
  total: Score;
  white: Score;
  black: Score;
  peak: { rating: number; date: string } | null;
  firstYear: number | null;
  lastYear: number | null;
  byYear: (Score & { year: number })[];
  ratingHistory: { month: string; rating: number }[];
  openings: { white: Line[]; black: Line[] };
  ecos: { white: (Score & { eco: string; name?: string | null })[]; black: (Score & { eco: string; name?: string | null })[] };
  opponents: (Score & { name: string; rating: number | null })[];
  bestWins: { db?: number; id: number | string; white: string; black: string; whiteElo: number | null; blackElo: number | null; result: string; date: string; event: string; own?: boolean }[];
  ms: number;
}
interface Profile {
  name: string;
  fideId: number | null;
  fideMatch: "header" | "exact" | "likely" | "manual" | null;
  federation: string | null;
  birthYear: number | null;
  title: string | null;
  ratingStandard: number | null;
  ratingRapid: number | null;
  ratingBlitz: number | null;
  photo: string | null;
  photoCredit: string | null;
  photoLicense: string | null;
  photoSource: string | null;
  bio: string | null;
  bioSource: string | null;
  lookedUpAt: string | null;
}
interface Game {
  db: number;
  id: number;
  white: string;
  black: string;
  whiteElo: number | null;
  blackElo: number | null;
  result: string;
  date: string;
  event: string;
  eco: string | null;
  plies: number;
}

const fmt = new Intl.NumberFormat("en-GB");
export const playerHref = (name: string) => `/games/players/${encodeURIComponent(name)}`;

/** The first two sentences of a biography (about 260 letters at most): who they are, without the whole career. */
function shortBio(text: string): string {
  const sentences = text.match(/[^.!?]+[.!?]+(?=\s|$)/g) ?? [text];
  let out = "";
  for (const x of sentences.slice(0, 2)) {
    if (out && out.length + x.length > 260) break;
    out += x;
  }
  out = out.trim() || text;
  return out.length > 280 ? `${out.slice(0, 260).replace(/\s\S*$/, "")}…` : out;
}

export function Initials({ name, size = "size-24" }: { name: string; size?: string }) {
  const parts = name.replace(/,/g, " ").split(/\s+/).filter(Boolean);
  const letters = (parts[1]?.[0] ?? "") + (parts[0]?.[0] ?? "");
  return (
    <span aria-hidden className={`${size} grid shrink-0 place-items-center rounded-panel bg-surface-sunk font-display text-[1.6rem] text-ink-soft`}>
      {letters.toUpperCase() || "?"}
    </span>
  );
}

function Bar({ s }: { s: Score }) {
  const t = s.wins + s.draws + s.losses || 1;
  return (
    <span className="flex h-2 w-full overflow-hidden rounded-full" role="img" aria-label={`${s.wins} won, ${s.draws} drawn, ${s.losses} lost`}>
      <span style={{ width: `${(s.wins / t) * 100}%` }} className="bg-good" />
      <span style={{ width: `${(s.draws / t) * 100}%` }} className="bg-ink-faint" />
      <span style={{ width: `${(s.losses / t) * 100}%` }} className="bg-blunder" />
    </span>
  );
}

function Stat({ label, value, sub }: { label: string; value: React.ReactNode; sub?: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-caption text-ink-soft">{label}</dt>
      <dd className="tabular text-h3 font-display leading-tight">{value}</dd>
      {sub && <dd className="text-caption text-ink-soft">{sub}</dd>}
    </div>
  );
}

const gameColumns: Column<Game>[] = [
  { id: "white", header: "White", className: "max-w-[12rem] truncate", sortValue: (g) => g.white, cell: (g) => <span className="font-semibold">{g.white}</span> },
  { id: "whiteElo", header: "Elo", align: "right", sortValue: (g) => g.whiteElo, cell: (g) => <span className="text-ink-soft">{g.whiteElo ?? ""}</span> },
  { id: "black", header: "Black", className: "max-w-[12rem] truncate", sortValue: (g) => g.black, cell: (g) => <span className="font-semibold">{g.black}</span> },
  { id: "blackElo", header: "Elo", align: "right", sortValue: (g) => g.blackElo, cell: (g) => <span className="text-ink-soft">{g.blackElo ?? ""}</span> },
  { id: "result", header: "Result", sortValue: (g) => g.result, cell: (g) => <span className="tabular">{g.result === "1/2-1/2" ? "½-½" : g.result}</span> },
  { id: "eco", header: "ECO", sortValue: (g) => g.eco, cell: (g) => <span className="tabular text-ink-soft">{g.eco ?? ""}</span> },
  { id: "date", header: "Date", sortValue: (g) => g.date, cell: (g) => <span className="tabular whitespace-nowrap text-ink-soft">{g.date.replace(/\.\?\?/g, "").replace("????", "")}</span> },
  { id: "event", header: "Event", hideable: true, className: "max-w-[14rem] truncate text-ink-soft", sortValue: (g) => g.event, cell: (g) => (g.event === "?" ? "" : g.event) },
];

/** A player's page: who they are, their career in numbers, their rating over time, what they play, who they play, and their games. */
/** A line opened on the analysis board as its moves from the starting position, so you can step back through them. */
function lineHref(l: { moves: string[]; fen: string }): string {
  try {
    const ucis = replaySan(START_FEN, l.moves).map((m) => m.uci);
    if (ucis.length === l.moves.length && ucis.length > 0) return `/analysis?moves=${ucis.join(",")}`;
  } catch {}
  return `/analysis?fen=${encodeURIComponent(l.fen)}`;
}

export function PlayerView({ name, me = false }: { name: string; me?: boolean }) {
  const [data, setData] = useState<{
    page: Page | { found: false };
    profile: Profile | null;
    aliases: string[];
    engine?: { available: boolean; message?: string };
    accounts?: AccountOption[];
    selectedAccount?: string;
  } | null>(null);
  const [accountParam, setAccountParam] = useState<string | null>(null);
  const [tab, setTab] = useState<"overview" | "openings" | "opponents" | "games">("overview");
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [games, setGames] = useState<{ list: Game[]; page: number; more: boolean; sort: { id: string; dir: "asc" | "desc" } } | null>(null);
  const [spellings, setSpellings] = useState(false);
  const [fidePick, setFidePick] = useState<{ id: number; name: string; fed: string | null; standard: number | null; birth: number | null }[] | null>(null);
  const file = useRef<HTMLInputElement>(null);

  const load = useCallback(
    (acct?: string | null) => {
      const meUrl = acct ? `/api/players?me=1&account=${encodeURIComponent(acct)}` : "/api/players?me=1";
      fetch(me ? meUrl : `/api/players?name=${encodeURIComponent(name)}`)
        .then((r) => r.json())
        .then((j) =>
          setData(
            me
              ? {
                  page: j.page,
                  profile: null,
                  aliases: [],
                  accounts: Array.isArray(j.accounts) ? (j.accounts as AccountOption[]) : [],
                  selectedAccount: typeof j.selectedAccount === "string" ? j.selectedAccount : "all",
                }
              : j,
          ),
        )
        .catch(() => setData({ page: { found: false }, profile: null, aliases: [] }));
    },
    [name, me],
  );
  useEffect(() => {
    load(accountParam);
  }, [load, accountParam]);

  const loadGames = useCallback(
    (page: number, sort: { id: string; dir: "asc" | "desc" }) => {
      const p = new URLSearchParams({ search: "1", player: name, nameMode: "exact", page: String(page), sort: sort.id, dir: sort.dir });
      fetch(`/api/databases?${p}`)
        .then((r) => r.json())
        .then((j) => setGames({ list: j.games ?? [], page, more: !!j.more, sort }))
        .catch(() => {});
    },
    [name],
  );
  useEffect(() => {
    if (tab === "games" && !games && !me) loadGames(0, { id: "date", dir: "desc" });
  }, [tab, games, me, loadGames]);

  const post = async (body: Record<string, unknown>) => {
    const r = await fetch("/api/players", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error ?? "That didn't work.");
    return j;
  };

  // The first time a player's page is opened, their picture and details are looked up without being asked.
  const autoTried = useRef(false);
  const needsLookUp = !me && !!data && data.page.found && !data.profile?.lookedUpAt;
  useEffect(() => {
    if (!needsLookUp || autoTried.current || !data) return;
    autoTried.current = true;
    const pg = data.page as Page;
    const t = setTimeout(async () => {
      setBusy("lookup");
      try {
        await post({ action: "lookup", name: pg.name, fide: pg.fide, peak: pg.peak?.rating ?? null });
        load();
      } catch {}
      setBusy(null);
    }, 0);
    return () => clearTimeout(t);
    // Once for the page: `post` is made anew on every render and `data` is read at that moment.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needsLookUp]);

  if (!data) return <div className="skeleton h-64 w-full" aria-busy aria-label="Loading the player" />;
  const page = data.page;
  const profile = data.profile;
  const meAccounts = me ? (data.accounts ?? []) : [];
  const activeMeAccount = accountParam ?? data.selectedAccount ?? "all";
  const accountSelector =
    me && meAccounts.length > 1 ? (
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <label className="inline-flex max-w-full items-center gap-2 text-small">
          <span className="text-ink-soft">Account</span>
          <select
            aria-label="Filter by account"
            value={activeMeAccount}
            onChange={(e) => setAccountParam(e.target.value)}
            className="h-9 max-w-full rounded-control border border-line-strong bg-paper px-3 text-small font-medium text-ink outline-none focus:border-brass"
          >
            {meAccounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.username} · {a.site === "chesscom" ? "Chess.com" : "Lichess"}
                {a.role === "primary" ? " (Primary)" : ""}
              </option>
            ))}
            <option value="all">All accounts</option>
          </select>
        </label>
      </div>
    ) : null;

  if (!page.found) {
    return (
      <div className="mt-5">
        {accountSelector}
        <p className="rounded-panel border border-dashed border-line-strong px-4 py-5 text-small text-ink-soft">
          {data.engine && !data.engine.available ? data.engine.message : me ? "No games for this account yet. Import games or switch accounts above." : `No games by "${name}" in your databases.`}
        </p>
      </div>
    );
  }
  const p = page as Page;
  const display = me ? p.name || "You" : p.name;
  const title = profile?.title ?? p.title;

  const lookUp = async () => {
    setBusy("lookup");
    setNotice(null);
    try {
      const j = await post({ action: "lookup", name: p.name, fide: p.fide, peak: p.peak?.rating ?? null });
      setNotice(j.profile?.photo || j.profile?.bio ? null : j.profile?.fideId ? "Matched in FIDE's list; no photo or biography was found." : "Nothing was found for this player online. Their page is built from their games.");
      load();
    } catch (e) {
      setNotice((e as Error).message);
    }
    setBusy(null);
  };

  const ratings = profile && (profile.ratingStandard || profile.ratingRapid || profile.ratingBlitz);

  const Heading = me ? "h2" : "h1";

  return (
    <div className="mt-5">
      {accountSelector}
      {/* Who */}
      <section className="flex flex-wrap items-start gap-5 rounded-panel border border-line bg-surface p-5">
        <figure className="shrink-0">
          {profile?.photo ? (
            // eslint-disable-next-line @next/next/no-img-element -- a local photo served by the app
            <img src={`/api/players/photo?file=${profile.photo}`} alt={`${display}`} className="size-40 rounded-panel object-cover" />
          ) : (
            <Initials name={display} size="size-40" />
          )}
          {profile?.photo && profile.photoCredit && (
            <figcaption className="mt-1 max-w-40 truncate text-[10px] leading-tight text-ink-faint" title={`Photo: ${profile.photoCredit}${profile.photoLicense ? `, ${profile.photoLicense}` : ""}`}>
              {profile.photoSource ? (
                <a href={profile.photoSource} target="_blank" rel="noreferrer" className="hover:underline">
                  {profile.photoCredit}
                  {profile.photoLicense ? `, ${profile.photoLicense}` : ""}
                </a>
              ) : (
                profile.photoCredit
              )}
            </figcaption>
          )}
        </figure>
        <div className="min-w-0 flex-1">
          <Heading className="flex flex-wrap items-baseline gap-2 text-[1.75rem] leading-[1.15] sm:text-h2">
            {title && <span className="rounded-[4px] bg-brass-wash px-1.5 text-small font-semibold text-brass-text">{title}</span>}
            {/* eslint-disable-next-line @next/next/no-img-element -- a small local flag */}
            {flagOf(profile?.federation) && <img src={flagOf(profile?.federation)!} alt={profile?.federation ?? ""} title={profile?.federation ?? ""} className="h-5 w-[1.875rem] shrink-0 self-center rounded-[2px] object-cover ring-1 ring-line" />}
            {display}
          </Heading>
          <p className="mt-1 text-small text-ink-soft">
            {[
              flagOf(profile?.federation) ? null : profile?.federation,
              profile?.birthYear ? `born ${profile.birthYear}` : null,
              p.firstYear ? `${fmt.format(p.total.games)} games from ${p.firstYear} to ${p.lastYear}` : null,
            ]
              .filter(Boolean)
              .join(", ")}
            {profile?.fideId && (
              <>
                {" "}
                <a href={`https://ratings.fide.com/profile/${profile.fideId}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 text-brass-text hover:underline">
                  FIDE {profile.fideId}
                  <ExternalLink aria-hidden className="size-3" />
                </a>
                {profile.fideMatch === "likely" && <span className="text-ink-faint"> (likely match)</span>}
              </>
            )}
          </p>
          {ratings ? (
            <p className="tabular mt-2 flex flex-wrap gap-x-5 text-small">
              {profile.ratingStandard && (
                <span>
                  <span className="text-ink-soft">Standard </span>
                  <span className="font-semibold">{profile.ratingStandard}</span>
                </span>
              )}
              {profile.ratingRapid && (
                <span>
                  <span className="text-ink-soft">Rapid </span>
                  <span className="font-semibold">{profile.ratingRapid}</span>
                </span>
              )}
              {profile.ratingBlitz && (
                <span>
                  <span className="text-ink-soft">Blitz </span>
                  <span className="font-semibold">{profile.ratingBlitz}</span>
                </span>
              )}
              <span className="text-ink-faint">FIDE list</span>
            </p>
          ) : null}
          {data.aliases.length > 0 && <p className="mt-1 text-caption text-ink-soft">Also written as {data.aliases.join(", ")}</p>}
          {profile?.bio && (
            <p className="mt-3 max-w-[70ch] text-small">
              {shortBio(profile.bio)}{" "}
              {profile.bioSource && (
                <a href={profile.bioSource} target="_blank" rel="noreferrer" className="text-caption text-brass-text hover:underline">
                  Wikipedia
                </a>
              )}
            </p>
          )}
          {notice && <p className="mt-2 text-small text-ink-soft">{notice}</p>}
        </div>
        {!me && (
          <div className="order-last flex w-full flex-wrap gap-1.5 border-t border-line pt-3">
            <Button variant="secondary" onClick={() => void lookUp()} disabled={!!busy} icon={<Search aria-hidden className="size-4" />}>
              {busy === "lookup" ? "Looking up…" : profile?.lookedUpAt ? "Look up again" : "Find photo and details"}
            </Button>
            <Button variant="quiet" onClick={() => file.current?.click()} icon={<Camera aria-hidden className="size-4" />}>
              Photo
            </Button>
            <input
              ref={file}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="sr-only"
              aria-label="Choose a photo of this player"
              tabIndex={-1}
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                const form = new FormData();
                form.set("name", p.name);
                form.set("photo", f);
                const r = await fetch("/api/players", { method: "POST", body: form });
                if (!r.ok) setNotice((await r.json().catch(() => ({}))).error ?? "Couldn't save the photo.");
                load();
              }}
            />
            <Button variant="quiet" onClick={() => setSpellings(true)} icon={<Users aria-hidden className="size-4" />}>
              Spellings
            </Button>
            <Link href={`/games/players/compare?a=${encodeURIComponent(p.name)}`} className="inline-flex h-10 items-center rounded-control px-3 text-small font-semibold text-ink-soft hover:bg-surface-sunk hover:text-ink">
              Compare
            </Link>
            <Link href={`/learn/prep/opponent?player=${encodeURIComponent(p.name)}`} className="inline-flex h-10 items-center rounded-control px-3 text-small font-semibold text-ink-soft hover:bg-surface-sunk hover:text-ink">
              Prepare against
            </Link>
          </div>
        )}
      </section>

      {/* Numbers */}
      <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-4 border-y border-line py-4 sm:grid-cols-5">
        <Stat label="Games" value={fmt.format(p.total.games)} sub={`${p.total.score}% score`} />
        <Stat
          label="As White"
          value={`${p.white.score}%`}
          sub={
            <>
              {fmt.format(p.white.games)} games,{" "}
              <span className="whitespace-nowrap">
                +{p.white.wins} ={p.white.draws} −{p.white.losses}
              </span>
            </>
          }
        />
        <Stat
          label="As Black"
          value={`${p.black.score}%`}
          sub={
            <>
              {fmt.format(p.black.games)} games,{" "}
              <span className="whitespace-nowrap">
                +{p.black.wins} ={p.black.draws} −{p.black.losses}
              </span>
            </>
          }
        />
        <Stat label="Peak rating" value={p.peak?.rating ?? "–"} sub={p.peak?.date.replace(/\.\?\?/g, "")} />
        <Stat label="Years" value={p.firstYear ? `${p.lastYear! - p.firstYear + 1}` : "–"} sub={p.firstYear ? `${p.firstYear} to ${p.lastYear}` : undefined} />
      </dl>

      <div role="tablist" aria-label="Player" className="mt-6 inline-flex max-w-full flex-wrap rounded-control border border-line bg-surface-sunk p-0.5">
        {(
          [
            ["overview", "Rating and results"],
            ["openings", "Openings"],
            ["opponents", "Opponents"],
            ...(me ? [] : [["games", "Games"]]),
          ] as [typeof tab, string][]
        ).map(([k, l]) => (
          <button
            key={k}
            role="tab"
            type="button"
            aria-selected={tab === k}
            onClick={() => setTab(k)}
            className={`inline-flex h-9 items-center whitespace-nowrap rounded-[5px] px-3 text-small font-semibold transition-colors ${tab === k ? "border border-line-strong/80 bg-surface text-ink shadow-[var(--shadow-xs)]" : "border border-transparent text-ink-soft hover:text-ink"}`}
          >
            {l}
          </button>
        ))}
      </div>

      <div className="pt-5">
        {tab === "overview" && (
          <div className="grid gap-8 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <section aria-labelledby="rating-h">
              <h2 id="rating-h" className={GROUP_HEAD}>
                {me ? "Your rating in your games" : "Rating in their games, by month"}
              </h2>
              {p.ratingHistory.length >= 2 ? (
                <div className="mt-2">
                  <LineChart label="Rating" points={p.ratingHistory.map((h) => ({ x: h.month.length === 7 ? `${h.month}-15` : h.month, y: h.rating }))} height={220} monthly={(p.ratingHistory[0]?.month.length ?? 7) === 7} />
                </div>
              ) : (
                <p className="mt-2 text-small text-ink-soft">Not enough rated games for a chart.</p>
              )}
            </section>
            <section aria-labelledby="years-h">
              <h2 id="years-h" className={GROUP_HEAD}>
                Results by year
              </h2>
              <div className="mt-2 overflow-hidden rounded-panel border border-line bg-surface">
                <table className="w-full text-small">
                  <thead>
                    <tr className="border-b border-line bg-surface-sunk/60 text-caption text-ink-soft">
                      <th scope="col" className="py-2 pl-3.5 text-left font-semibold">
                        Year
                      </th>
                      <th scope="col" className="py-2 text-right font-semibold">
                        Games
                      </th>
                      <th scope="col" className="py-2 text-right font-semibold">
                        Score
                      </th>
                      <th scope="col" className="w-2/5 py-2 pl-4 pr-3.5 font-semibold">
                        <span className="sr-only">Results</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {[...p.byYear].reverse().slice(0, 25).map((y) => (
                      <tr key={y.year} className="transition-colors hover:bg-surface-sunk">
                        <td className="tabular py-1.5 pl-3.5">{y.year}</td>
                        <td className="tabular py-1.5 text-right">{fmt.format(y.games)}</td>
                        <td className="tabular py-1.5 text-right">{y.score}%</td>
                        <td className="py-1.5 pl-4 pr-3.5">
                          <Bar s={y} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}

        {tab === "openings" && (
          <div className="grid gap-8 lg:grid-cols-2">
            {(["white", "black"] as const).map((c) => (
              <section key={c} aria-labelledby={`op-${c}`}>
                <h2 id={`op-${c}`} className={GROUP_HEAD}>
                  With {c === "white" ? "White" : "Black"}
                </h2>
                <ul className="mt-2 divide-y divide-line overflow-hidden rounded-panel border border-line bg-surface">
                  {p.openings[c].map((l, i) => (
                    <li key={i}>
                      <Link href={lineHref(l)} className="grid grid-cols-[minmax(0,1fr)_3.5rem_3.5rem_5rem] items-center gap-3 px-3.5 py-2 text-small transition-colors hover:bg-surface-sunk" title="Open on the analysis board">
                        <span className="min-w-0">
                          {l.name && <span className="block truncate font-semibold">{l.name}</span>}
                          <span className={`block truncate ${l.name ? "text-caption text-ink-soft" : ""}`}>
                            {l.moves.map((s, k) => (
                              <RunMove key={k} label={k % 2 === 0 && `${k / 2 + 1}.`} san={s} />
                            ))}
                          </span>
                        </span>
                        <span className="tabular text-right">{fmt.format(l.games)}</span>
                        <span className="tabular text-right text-ink-soft">{l.score}%</span>
                        <Bar s={l} />
                      </Link>
                    </li>
                  ))}
                </ul>
                {p.ecos[c].length > 0 && (
                  <More label="By ECO code" className="mt-3">
                    <ul className="divide-y divide-line overflow-hidden rounded-panel border border-line bg-surface">
                      {p.ecos[c].slice(0, 8).map((e) => (
                        <li key={e.eco} className="grid grid-cols-[2.5rem_minmax(0,1fr)_3.5rem_3.5rem_5rem] items-center gap-3 px-3 py-1.5 text-small">
                          <span className="tabular text-ink-soft">{e.eco}</span>
                          <span className="min-w-0 truncate text-ink">{e.name ?? ""}</span>
                          <span className="tabular text-right text-ink">{fmt.format(e.games)}</span>
                          <span className="tabular text-right">{e.score}%</span>
                          <Bar s={e} />
                        </li>
                      ))}
                    </ul>
                  </More>
                )}
              </section>
            ))}
          </div>
        )}

        {tab === "opponents" && (
          <div className="grid gap-8 lg:grid-cols-2">
            <section aria-labelledby="opp-h">
              <h2 id="opp-h" className={GROUP_HEAD}>
                Played most
              </h2>
              <ul className="mt-2 divide-y divide-line overflow-hidden rounded-panel border border-line bg-surface">
                {p.opponents.map((o) => (
                  <li key={o.name} className="grid grid-cols-[minmax(0,1fr)_3rem_3.5rem_4.5rem] items-center gap-3 px-3.5 py-2 text-small">
                    {me ? (
                      <span className="truncate font-semibold">{o.name}</span>
                    ) : (
                      <Link href={playerHref(o.name)} className="truncate font-semibold hover:underline">
                        {o.name}
                      </Link>
                    )}
                    <span className="tabular text-right">{o.games}</span>
                    <span className="tabular text-right text-ink-soft">{o.score}%</span>
                    {!me ? (
                      <Link href={`/games/players/compare?a=${encodeURIComponent(p.name)}&b=${encodeURIComponent(o.name)}`} className="text-right text-caption text-brass-text hover:underline">
                        Head to head
                      </Link>
                    ) : (
                      <span />
                    )}
                  </li>
                ))}
              </ul>
            </section>
            <section aria-labelledby="wins-h">
              <h2 id="wins-h" className={GROUP_HEAD}>
                Best wins, by the opponent&apos;s rating
              </h2>
              <ul className="mt-2 divide-y divide-line overflow-hidden rounded-panel border border-line bg-surface">
                {p.bestWins.map((g) => (
                  <li key={`${g.db ?? "own"}-${g.id}`}>
                    <Link href={g.own ? `/games/${g.id}` : `/analysis?ref=${g.db}-${g.id}`} className="flex items-baseline justify-between gap-3 px-3.5 py-2 text-small transition-colors hover:bg-surface-sunk">
                      <span className="min-w-0 truncate">
                        <span className="font-semibold">{g.white}</span> {g.whiteElo ?? ""} <span className="text-ink-faint">vs</span> <span className="font-semibold">{g.black}</span> {g.blackElo ?? ""}
                      </span>
                      <span className="tabular shrink-0 text-ink-soft">
                        {g.result}, {g.date.slice(0, 4)}
                        <ChevronRight aria-hidden className="ml-1 inline size-3.5" />
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        )}

        {tab === "games" && !me && (
          <div className="mt-8">
            {!games ? (
              <div className="skeleton h-40 w-full" />
            ) : (
              <>
                <DataTable
                  rows={games.list}
                  rowKey={(g) => `${g.db}-${g.id}`}
                  rowHref={(g) => `/analysis?ref=${g.db}-${g.id}`}
                  storageKey="player-games"
                  caption={`Games of ${p.name}`}
                  minWidth="720px"
                  maxHeight="calc(100dvh - 22rem)"
                  columns={gameColumns}
                  sort={games.sort}
                  onSortChange={(s) => s && loadGames(0, s)}
                />
                <div className="mt-2 flex gap-1">
                  <Button variant="quiet" disabled={games.page === 0} onClick={() => loadGames(games.page - 1, games.sort)}>
                    Previous
                  </Button>
                  <Button variant="quiet" disabled={!games.more} onClick={() => loadGames(games.page + 1, games.sort)}>
                    Next
                  </Button>
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {spellings && (
        <Dialog label="Spellings and FIDE record" onClose={() => setSpellings(false)}>
          <div className="flex flex-col gap-5 p-6">
            <section>
              <h2 className="text-h3">Other spellings</h2>
              <p className="mt-1 text-small text-ink-soft">Games under another spelling (&quot;Carlsen, M.&quot;) are counted on this page once it&apos;s added here.</p>
              <ul className="mt-2">
                {data.aliases.map((a) => (
                  <li key={a} className="flex items-center justify-between border-t border-line py-1.5 text-small">
                    {a}
                    <button type="button" aria-label={`Remove ${a}`} onClick={() => void post({ action: "unalias", alias: a }).then(load)} className="grid size-7 place-items-center rounded-control hover:bg-surface-sunk">
                      <X aria-hidden className="size-4" />
                    </button>
                  </li>
                ))}
              </ul>
              <form
                className="mt-2 flex gap-2"
                onSubmit={async (e) => {
                  e.preventDefault();
                  const input = (e.currentTarget.elements.namedItem("alias") as HTMLInputElement).value.trim();
                  if (!input) return;
                  await post({ action: "alias", name: p.name, alias: input });
                  (e.currentTarget.elements.namedItem("alias") as HTMLInputElement).value = "";
                  load();
                }}
              >
                <input name="alias" placeholder="Another spelling, exactly as in the games" className="h-9 flex-1 rounded-control border border-line-strong bg-paper px-2.5 text-small outline-none focus:border-brass" />
                <Button type="submit" variant="secondary">
                  Add
                </Button>
              </form>
            </section>
            <section>
              <h2 className="text-h3">FIDE record</h2>
              <p className="mt-1 text-small text-ink-soft">
                {profile?.fideId ? `Linked to FIDE ${profile.fideId} (${profile.fideMatch === "manual" ? "chosen by you" : profile.fideMatch === "header" ? "from the game headers" : profile.fideMatch === "exact" ? "exact name match" : "likely match"}).` : "Not linked."} Needs FIDE&apos;s list, downloaded from the player explorer.
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <Button
                  variant="secondary"
                  onClick={async () => {
                    const r = await fetch(`/api/players?candidates=${encodeURIComponent(p.name)}&peak=${p.peak?.rating ?? ""}`).then((x) => x.json());
                    setFidePick(r.candidates ?? []);
                  }}
                >
                  Choose from FIDE&apos;s list
                </Button>
                {profile?.fideId && (
                  <Button variant="quiet" onClick={() => void post({ action: "link-fide", name: p.name, fideId: null }).then(load)}>
                    Not this player
                  </Button>
                )}
              </div>
              {fidePick && (
                <ul className="mt-2">
                  {fidePick.length === 0 && <li className="text-small text-ink-soft">No one in FIDE&apos;s list by that name (or the list isn&apos;t downloaded).</li>}
                  {fidePick.map((f) => (
                    <li key={f.id}>
                      <button
                        type="button"
                        onClick={() => void post({ action: "link-fide", name: p.name, fideId: f.id }).then(() => (setFidePick(null), load()))}
                        className="flex w-full items-baseline justify-between gap-3 border-t border-line px-1 py-1.5 text-left text-small hover:bg-surface-sunk"
                      >
                        <span>
                          {/* eslint-disable-next-line @next/next/no-img-element -- a small local flag */}
                          {flagOf(f.fed) && <img src={flagOf(f.fed)!} alt={f.fed ?? ""} title={f.fed ?? ""} className="mr-1.5 inline-block h-3.5 w-5 -translate-y-px rounded-[2px] object-cover ring-1 ring-line" />}
                          <span className="font-semibold">{f.name}</span> {!flagOf(f.fed) && <span className="text-ink-soft">{f.fed}</span>}
                        </span>
                        <span className="tabular text-ink-soft">
                          {f.standard ?? "unrated"}
                          {f.birth ? `, born ${f.birth}` : ""}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </Dialog>
      )}
    </div>
  );
}
