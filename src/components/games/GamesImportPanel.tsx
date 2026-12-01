"use client";

import { Download, FileText, RefreshCw } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { FIELD_LABEL } from "@/components/ui/Text";
import { postJson } from "@/lib/http";

export type Source = "lichess" | "chesscom" | "pgn";
export const SOURCE_NAME: Record<Source, string> = { lichess: "Lichess", chesscom: "Chess.com", pgn: "PGN" };

/** Modal/inline form to import games from Lichess, Chess.com, or a PGN file/paste. */
export function ImportPanel({
  accounts,
  onImported,
  hasGames,
}: {
  accounts: { lichess?: string; chesscom?: string };
  onImported: () => void;
  hasGames: boolean;
}) {
  const [source, setSource] = useState<Source>(accounts.chesscom && !accounts.lichess ? "chesscom" : "lichess");
  const [username, setUsername] = useState(accounts.lichess ?? accounts.chesscom ?? "");
  const [howMany, setHowMany] = useState(50);
  const [pgn, setPgn] = useState("");
  const [state, setState] = useState<{ kind: "idle" } | { kind: "busy" } | { kind: "error"; message: string } | { kind: "done"; message: string }>({
    kind: "idle",
  });

  const pick = (s: Source) => {
    setSource(s);
    setState({ kind: "idle" });
    if (s !== "pgn") setUsername(accounts[s] ?? "");
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setState({ kind: "busy" });
    const body = source === "pgn" ? { source, pgn } : howMany === 0 ? { source, username: username.trim(), all: true } : { source, username: username.trim(), max: howMany };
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
      onImported();
    } catch {
      setState({ kind: "error", message: "Couldn't reach the app's server. Is it still running?" });
    }
  };

  const synced = source !== "pgn" && accounts[source] && accounts[source]!.toLowerCase() === username.trim().toLowerCase();

  return (
    <section aria-labelledby="import-heading" className={hasGames ? "p-6" : "mt-6 rounded-panel border border-line-strong bg-surface p-5 sm:p-6"}>
      <h2 id="import-heading" className="text-h3">
        {hasGames ? "Bring in new games" : "Bring in your games"}
      </h2>
      <p className="mt-1 max-w-[60ch] text-small text-ink-soft">
        Your most recent games are imported and checked by the engine, move by move, in the background. Only public game data is read.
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
            <label htmlFor="username-input" className={`block ${FIELD_LABEL}`}>
              Your {SOURCE_NAME[source]} username
            </label>
            <input
              id="username-input"
              data-autofocus
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="username"
              autoCapitalize="off"
              spellCheck={false}
              placeholder="username"
              className="mt-2 h-11 w-full max-w-sm rounded-control border border-line-strong bg-paper px-3 text-body outline-none placeholder:text-ink-faint focus:border-brass"
            />
            <label className="mt-3 flex items-center gap-2 text-small">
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
                  ? "Your whole history: blitz and rapid are analyzed in the background, newest first (a few seconds each); bullet games are kept for openings and statistics."
                  : "Each game takes a few seconds to analyze."}
              </span>
            </label>
          </>
        )}
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Button
            type="submit"
            variant="primary"
            disabled={state.kind === "busy" || (source === "pgn" ? !pgn.trim() : !username.trim())}
            icon={
              source === "pgn" ? (
                <FileText aria-hidden className="size-4" />
              ) : synced ? (
                <RefreshCw aria-hidden className="size-4" />
              ) : (
                <Download aria-hidden className="size-4" />
              )
            }
          >
            {state.kind === "busy"
              ? "Importing…"
              : source === "pgn"
                ? "Import these games"
                : synced
                  ? "Check for new games"
                  : howMany === 0
                    ? "Import every game I've played"
                    : `Import my last ${howMany} games`}
          </Button>
          <span aria-live="polite" className={`text-small ${state.kind === "error" ? "text-blunder" : "text-ink-soft"}`}>
            {state.kind === "error" || state.kind === "done" ? state.message : ""}
          </span>
        </div>
      </form>
    </section>
  );
}
