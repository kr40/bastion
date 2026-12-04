"use client";

import { Download, FileText, RefreshCw, Search } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { FIELD_LABEL } from "@/components/ui/Text";
import { postJson } from "@/lib/http";

export type Source = "lichess" | "chesscom" | "pgn";
export const SOURCE_NAME: Record<Source, string> = { lichess: "Lichess", chesscom: "Chess.com", pgn: "PGN" };

export interface ConnectedAccountInfo {
  id: string;
  site: "chesscom" | "lichess";
  username: string;
  role: "primary" | "secondary";
}

interface AccountPreview {
  site: "chesscom" | "lichess";
  username: string;
  name: string | null;
  avatar: string | null;
  joinedYear: number | null;
  ratings: { speed: string; rating: number; games: number }[];
  totalGames: number;
}

const fmt = new Intl.NumberFormat("en-US");

/** Modal/inline form to import games from Lichess, Chess.com, or a PGN file/paste with account preview & 2-account support. */
export function ImportPanel({
  accounts,
  connectedAccounts = [],
  onImported,
  hasGames,
}: {
  accounts: { lichess?: string; chesscom?: string };
  connectedAccounts?: ConnectedAccountInfo[];
  onImported: () => void;
  hasGames: boolean;
}) {
  const [source, setSource] = useState<Source>(accounts.chesscom && !accounts.lichess ? "chesscom" : "lichess");
  const [username, setUsername] = useState(accounts.chesscom && !accounts.lichess ? (accounts.chesscom ?? "") : (accounts.lichess ?? accounts.chesscom ?? ""));
  const [howMany, setHowMany] = useState(50);
  const [pgn, setPgn] = useState("");
  const [preview, setPreview] = useState<AccountPreview | null>(null);
  const [checking, setChecking] = useState(false);
  const [mode, setMode] = useState<"add" | "replace">("add");
  const [replaceId, setReplaceId] = useState<string>("");
  const [purgeOld, setPurgeOld] = useState(false);
  const [state, setState] = useState<{ kind: "idle" } | { kind: "busy" } | { kind: "error"; message: string } | { kind: "done"; message: string }>({
    kind: "idle",
  });

  const siteAccounts = source === "pgn" ? [] : connectedAccounts.filter((a) => a.site === source);
  const trimmed = username.trim();
  const matchedExisting = siteAccounts.find((a) => a.username.toLowerCase() === trimmed.toLowerCase());
  const isNewForSite = source !== "pgn" && trimmed.length > 0 && !matchedExisting && siteAccounts.length > 0;
  const siteAtMax = siteAccounts.length >= 2;
  const effectiveMode = siteAtMax ? "replace" : mode;
  const activeReplaceId = replaceId && siteAccounts.some((a) => a.id === replaceId) ? replaceId : (siteAccounts[0]?.id ?? "");

  const pick = (s: Source) => {
    setSource(s);
    setState({ kind: "idle" });
    setPreview(null);
    if (s !== "pgn") setUsername(accounts[s] ?? connectedAccounts.find((a) => a.site === s)?.username ?? "");
  };

  const verify = async () => {
    if (source === "pgn" || !trimmed) return;
    setChecking(true);
    setState({ kind: "idle" });
    setPreview(null);
    try {
      const res = await fetch(`/api/accounts?lookup=1&site=${source}&username=${encodeURIComponent(trimmed)}`);
      const j = (await res.json().catch(() => ({}))) as { preview?: AccountPreview; error?: string };
      if (!res.ok || !j.preview) return setState({ kind: "error", message: j.error ?? "Couldn't find that account." });
      setPreview(j.preview);
    } catch {
      setState({ kind: "error", message: "Couldn't reach the app's server." });
    } finally {
      setChecking(false);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setState({ kind: "busy" });
    const body =
      source === "pgn"
        ? { source, pgn }
        : {
            source,
            username: preview?.username ?? trimmed,
            ...(howMany === 0 ? { all: true } : { max: howMany }),
            ...(isNewForSite && effectiveMode === "replace" && activeReplaceId ? { replaceId: activeReplaceId, purgeOldGames: purgeOld } : {}),
          };
    try {
      const res = await postJson("/api/import", body);
      const json = (await res.json()) as { added?: number; skipped?: number; error?: string };
      if (!res.ok) return setState({ kind: "error", message: json.error ?? "Import failed." });
      const added = json.added ?? 0;
      setState({
        kind: "done",
        message:
          added === 0
            ? "You're up to date: no new games since last time."
            : `Added ${added} ${added === 1 ? "game" : "games"}. Each one is being analyzed now; reviews appear as they finish.`,
      });
      setPgn("");
      setPreview(null);
      onImported();
    } catch {
      setState({ kind: "error", message: "Couldn't reach the app's server. Is it still running?" });
    }
  };

  const synced = source !== "pgn" && (!!matchedExisting || (accounts[source] && accounts[source]!.toLowerCase() === trimmed.toLowerCase()));

  return (
    <section aria-labelledby="import-heading" className={hasGames ? "p-5 sm:p-6" : "mt-6 rounded-2xl border border-line-strong bg-surface p-5 sm:rounded-panel sm:p-6"}>
      <h2 id="import-heading" className="text-h3">
        {hasGames ? "Bring in new games" : "Bring in your games"}
      </h2>
      <p className="mt-1 max-w-[60ch] text-small text-ink-soft">
        Your most recent games are imported and checked by the engine in the background. You can connect up to 2 Chess.com and 2 Lichess accounts.
      </p>

      <div className="mt-5">
        <SegmentedControl
          label="Where your games are"
          value={source}
          onChange={pick}
          options={[
            { value: "lichess", label: "Lichess" },
            { value: "chesscom", label: "Chess.com" },
            { value: "pgn", label: "Paste PGN" },
          ]}
        />
      </div>

      <form onSubmit={submit} className="mt-4">
        {source === "pgn" ? (
          <>
            <label htmlFor="pgn-input" className={FIELD_LABEL}>
              PGN of one or more games
            </label>
            <textarea
              id="pgn-input"
              data-autofocus
              rows={5}
              value={pgn}
              onChange={(e) => setPgn(e.target.value)}
              placeholder={'[White "You"]\n[Black "Opponent"]\n\n1. e4 e5 2. Nf3 Nc6 …'}
              className="mt-2 w-full resize-y rounded-control border border-line-strong bg-paper px-3 py-2 font-mono text-small outline-none placeholder:text-ink-faint focus:border-brass"
            />
            <label className="mt-2 inline-flex cursor-pointer items-center gap-2 text-small font-semibold text-brass-text underline-offset-2 hover:underline">
              <FileText aria-hidden className="size-4" />
              Or choose a .pgn file (up to 500 games)
              <input
                type="file"
                accept=".pgn,text/plain,application/x-chess-pgn"
                className="sr-only"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (f) setPgn((await f.text()).slice(0, 2_000_000));
                  e.target.value = "";
                }}
              />
            </label>
          </>
        ) : (
          <>
            {siteAccounts.length > 0 && (
              <div className="mb-3 flex flex-wrap items-center gap-1.5">
                <span className="text-caption text-ink-soft">Connected:</span>
                {siteAccounts.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => {
                      setUsername(a.username);
                      setPreview(null);
                      setState({ kind: "idle" });
                    }}
                    className={`inline-flex h-7 items-center gap-1 rounded-full border px-2.5 text-caption font-semibold transition-colors ${
                      trimmed.toLowerCase() === a.username.toLowerCase() ? "border-brass/60 bg-brass-wash text-ink" : "border-line bg-surface-sunk text-ink-soft hover:text-ink"
                    }`}
                  >
                    {a.username}
                    {a.role === "primary" && <span className="text-[10px] opacity-75">· primary</span>}
                  </button>
                ))}
              </div>
            )}

            <label htmlFor="username-input" className={`block ${FIELD_LABEL}`}>
              Your {SOURCE_NAME[source]} username
            </label>
            <div className="mt-2 flex max-w-md items-center gap-2">
              <input
                id="username-input"
                data-autofocus
                value={username}
                onChange={(e) => {
                  setUsername(e.target.value);
                  setPreview(null);
                }}
                autoComplete="username"
                autoCapitalize="off"
                spellCheck={false}
                placeholder="username"
                className="h-11 min-w-0 flex-1 rounded-control border border-line-strong bg-paper px-3 text-body outline-none placeholder:text-ink-faint focus:border-brass"
              />
              {!synced && trimmed && (
                <Button type="button" variant="secondary" disabled={checking} onClick={() => void verify()} icon={<Search aria-hidden className="size-4" />}>
                  {checking ? "Checking…" : "Verify"}
                </Button>
              )}
            </div>

            {preview && (
              <div className="mt-3 flex items-center gap-3 rounded-2xl border border-brass/50 bg-surface-sunk/60 px-3.5 py-2.5 sm:rounded-panel">
                {preview.avatar && (
                  // eslint-disable-next-line @next/next/no-img-element -- public Chess.com avatar
                  <img src={preview.avatar} alt="" className="size-10 shrink-0 rounded-full object-cover ring-1 ring-line" />
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-small font-semibold text-ink">
                    {preview.username}
                    {preview.name ? <span className="ml-1 font-normal text-ink-soft">({preview.name})</span> : null}
                  </p>
                  <p className="tabular text-caption text-ink-soft">
                    {preview.joinedYear ? `Joined ${preview.joinedYear} · ` : ""}
                    {preview.ratings.slice(0, 3).map((r) => `${r.speed} ${r.rating}`).join(" · ") || `${fmt.format(preview.totalGames)} games`}
                  </p>
                </div>
              </div>
            )}

            {isNewForSite && (
              <div className="mt-3 rounded-2xl border border-line bg-surface-sunk/50 p-3 text-small sm:rounded-panel">
                {!siteAtMax ? (
                  <div className="flex flex-wrap gap-3">
                    <label className="inline-flex cursor-pointer items-center gap-1.5 font-semibold text-ink">
                      <input type="radio" name="import-account-mode" checked={effectiveMode === "add"} onChange={() => setMode("add")} className="accent-[var(--brass)]" />
                      Add as 2nd {SOURCE_NAME[source]} account
                    </label>
                    <label className="inline-flex cursor-pointer items-center gap-1.5 text-ink-soft">
                      <input type="radio" name="import-account-mode" checked={effectiveMode === "replace"} onChange={() => setMode("replace")} className="accent-[var(--brass)]" />
                      Replace {siteAccounts[0].username}
                    </label>
                  </div>
                ) : (
                  <p className="text-caption font-semibold text-ink">
                    You already have 2 {SOURCE_NAME[source]} accounts connected. Choose which one to replace:
                  </p>
                )}

                {effectiveMode === "replace" && (
                  <div className="mt-2 flex flex-col gap-2">
                    {siteAccounts.length > 1 && (
                      <select
                        value={activeReplaceId}
                        onChange={(e) => setReplaceId(e.target.value)}
                        className="h-9 max-w-xs rounded-control border border-line-strong bg-paper px-2 text-small outline-none focus:border-brass"
                      >
                        {siteAccounts.map((a) => (
                          <option key={a.id} value={a.id}>
                            Replace {a.username} ({a.role})
                          </option>
                        ))}
                      </select>
                    )}
                    <label className="inline-flex cursor-pointer items-center gap-2 text-caption text-ink-soft">
                      <input type="checkbox" checked={purgeOld} onChange={(e) => setPurgeOld(e.target.checked)} className="accent-[var(--brass)]" />
                      Also remove old games and mistake cards from {siteAccounts.find((a) => a.id === activeReplaceId)?.username}
                    </label>
                  </div>
                )}
              </div>
            )}

            <label className="mt-3 flex flex-wrap items-center gap-2 text-small">
              Games to bring in
              <select
                value={howMany}
                onChange={(e) => setHowMany(Number(e.target.value))}
                className="h-9 rounded-control border border-line-strong bg-paper px-2 text-small outline-none focus:border-brass"
              >
                {[20, 50, 100, 300].map((n) => (
                  <option key={n} value={n}>
                    Latest {n}
                  </option>
                ))}
                {source === "chesscom" && <option value={0}>Every game I&apos;ve played</option>}
              </select>
              <span className="text-caption text-ink-soft">
                {howMany === 0
                  ? "Your whole history: blitz and rapid are analyzed in the background, newest first; bullet games are kept for openings and statistics."
                  : "Each game takes a few seconds to analyze."}
              </span>
            </label>
          </>
        )}
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Button
            type="submit"
            variant="primary"
            disabled={state.kind === "busy" || (source === "pgn" ? !pgn.trim() : !trimmed)}
            icon={
              source === "pgn" ? (
                <FileText aria-hidden className="size-4" />
              ) : synced ? (
                <RefreshCw aria-hidden className={`size-4 ${state.kind === "busy" ? "animate-spin" : ""}`} />
              ) : (
                <Download aria-hidden className="size-4" />
              )
            }
          >
            {state.kind === "busy"
              ? source === "pgn"
                ? "Reading PGN…"
                : howMany === 0
                  ? "Bringing in your history…"
                  : "Bringing in games…"
              : source === "pgn"
                ? "Import PGN"
                : synced
                  ? "Fetch new games"
                  : isNewForSite && effectiveMode === "add"
                    ? "Connect & import"
                    : "Bring in games"}
          </Button>
          {state.kind === "error" && (
            <p role="alert" className="text-small text-blunder">
              {state.message}
            </p>
          )}
          {state.kind === "done" && (
            <p role="status" className="text-small text-good">
              {state.message}
            </p>
          )}
        </div>
      </form>
    </section>
  );
}
