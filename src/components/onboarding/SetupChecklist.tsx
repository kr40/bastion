"use client";

import { BookOpen, CheckCircle2, Cpu, Database, Download, ExternalLink, KeyRound, Layers, Puzzle, Sparkles } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { RowTag } from "@/components/ui/LessonList";

interface SetupStatus {
  accounts: { chesscom: string | null; lichess: string | null };
  gamesCount: number;
  engines: { active: string; activeName: string; localsCount: number; serversCount: number; detectedPaths: string[] };
  puzzles: { count: number };
  tablebases: {
    files: number;
    maxPieces: number;
    dir: string;
    remoteUrl: string;
    download: { state: "idle" | "running" | "done" | "error"; size?: "small" | "full"; note?: string };
  };
  databases: { count: number; totalGames: number; engineAvailable: boolean };
  books: { count: number; names: string[] };
  maia: { enabled: boolean; available: boolean; hasRemote: boolean; model: string };
  apis: { coach: boolean; lichess: boolean; youtube: boolean; twitch: boolean };
}

function Ext({ href, children }: { href: string; children: string }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-brass-text underline-offset-2 hover:underline">
      {children}
      <ExternalLink aria-hidden className="size-3" />
    </a>
  );
}

/**
 * Interactive setup checklist of optional engines, datasets, books, Maia-3, and API keys.
 * Every item works without setup (browser Stockfish, starter puzzles, online Lichess tablebases),
 * and each card explains what to download, where to get it, and lets you configure it in place.
 */
export function SetupChecklist() {
  const [status, setStatus] = useState<SetupStatus | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [bookPath, setBookPath] = useState("");
  const [message, setMessage] = useState<{ key: string; ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/setup");
      if (!res.ok) throw new Error("Couldn't read setup status.");
      setStatus((await res.json()) as SetupStatus);
      setLoadError(null);
    } catch {
      setLoadError("Couldn't check installed tools. Make sure the Bastion server is running and try again.");
    }
  }, []);

  useEffect(() => {
    let live = true;
    fetch("/api/setup")
      .then((res) => {
        if (!res.ok) throw new Error("Couldn't read setup status.");
        return res.json() as Promise<SetupStatus>;
      })
      .then((data) => {
        if (live) {
          setStatus(data);
          setLoadError(null);
        }
      })
      .catch(() => {
        if (live) setLoadError("Couldn't check installed tools. Make sure the Bastion server is running and try again.");
      });
    return () => {
      live = false;
    };
  }, []);

  // Poll while a tablebase download is running in the background.
  const tbRunning = status?.tablebases.download.state === "running";
  useEffect(() => {
    if (!tbRunning) return;
    const t = setInterval(() => void load(), 2500);
    return () => clearInterval(t);
  }, [tbRunning, load]);

  const act = async (key: string, payload: Record<string, unknown>, successText: string) => {
    setBusyKey(key);
    setMessage(null);
    try {
      const res = await fetch("/api/setup", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const j = (await res.json().catch(() => ({}))) as { error?: string; name?: string };
      if (!res.ok) throw new Error(j.error ?? "That didn't work.");
      setMessage({ key, ok: true, text: j.name ? `${j.name} added and set as active.` : successText });
      await load();
    } catch (e) {
      setMessage({ key, ok: false, text: (e as Error).message });
    } finally {
      setBusyKey(null);
    }
  };

  if (!status) {
    if (loadError) {
      return (
        <div role="alert" className="rounded-panel border border-line bg-surface p-4 text-small">
          <p className="text-blunder">{loadError}</p>
          <Button variant="secondary" className="mt-3" onClick={() => { setLoadError(null); void load(); }}>
            Try again
          </Button>
        </div>
      );
    }
    return (
      <div className="flex flex-col gap-3" aria-busy aria-label="Checking installed tools">
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className="skeleton h-20 w-full rounded-panel" />
        ))}
      </div>
    );
  }

  const fmt = new Intl.NumberFormat("en-US");
  const card = "rounded-panel border border-line bg-surface p-4";
  const badge = (ready: boolean, yesLabel: string, noLabel: string) =>
    ready ? (
      <RowTag tone="good">
        <span className="inline-flex items-center gap-1">
          <CheckCircle2 aria-hidden className="size-3.5" />
          {yesLabel}
        </span>
      </RowTag>
    ) : (
      <RowTag tone="plain">{noLabel}</RowTag>
    );

  return (
    <div className="flex flex-col gap-3">
      {/* 1. Chess Engine */}
      <div className={card}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="flex items-center gap-2 text-body font-semibold">
            <Cpu aria-hidden className="size-4 text-ink-soft" />
            Chess engine (Stockfish)
          </p>
          {badge(status.engines.localsCount > 0 || status.engines.serversCount > 0, status.engines.activeName, "Built-in browser engine")}
        </div>
        <p className="mt-1.5 text-small text-ink-soft">
          Bastion includes a browser Stockfish (depth 18) out of the box. Adding native Stockfish gives faster, deeper game reviews and full analysis. Download it from{" "}
          <Ext href="https://stockfishchess.org/download/">stockfishchess.org</Ext> or configure a remote engine in{" "}
          <Link href="/settings#engine-heading" className="font-semibold text-brass-text hover:underline">
            Settings → Engine
          </Link>
          .
        </p>
        {status.engines.detectedPaths.length > 0 && (
          <div className="mt-3 flex flex-col gap-2">
            {status.engines.detectedPaths.slice(0, 3).map((p) => (
              <div key={p} className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-line bg-surface-sunk/40 px-3 py-2">
                <span className="min-w-0 flex-1 break-all font-mono text-caption text-ink">{p}</span>
                <Button
                  variant="secondary"
                  disabled={busyKey !== null}
                  onClick={() => void act(`eng:${p}`, { action: "addDetectedEngine", path: p }, "Engine added.")}
                >
                  {busyKey === `eng:${p}` ? "Checking…" : "Use this engine"}
                </Button>
              </div>
            ))}
          </div>
        )}
        {message?.key.startsWith("eng:") && <p className={`mt-2 text-caption ${message.ok ? "text-good" : "text-blunder"}`}>{message.text}</p>}
      </div>

      {/* 2. Syzygy Tablebases */}
      <div className={card}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="flex items-center gap-2 text-body font-semibold">
            <Layers aria-hidden className="size-4 text-ink-soft" />
            Endgame tablebases (Syzygy)
          </p>
          {badge(
            status.tablebases.maxPieces >= 4,
            `Up to ${status.tablebases.maxPieces} pieces (${fmt.format(status.tablebases.files)} files)`,
            "Online only (Lichess)",
          )}
        </div>
        <p className="mt-1.5 text-small text-ink-soft">
          Exact endgame verdicts up to 7 pieces work online automatically. Installing local Syzygy tables answers 3–5 piece endings offline in under a millisecond.
        </p>
        {status.tablebases.maxPieces < 5 && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {status.tablebases.maxPieces < 4 && (
              <Button
                variant="secondary"
                icon={<Download aria-hidden className="size-3.5" />}
                disabled={tbRunning || busyKey !== null}
                onClick={() => void act("tb", { action: "downloadTablebases", size: "small" }, "Downloading 3–4 piece tables (~4 MB)…")}
              >
                Download 3–4 pieces (~4 MB)
              </Button>
            )}
            <Button
              variant="quiet"
              icon={<Download aria-hidden className="size-3.5" />}
              disabled={tbRunning || busyKey !== null}
              onClick={() => void act("tb", { action: "downloadTablebases", size: "full" }, "Downloading 3–5 piece tables (~940 MB)…")}
            >
              Download 3–5 pieces (~940 MB)
            </Button>
            <Link href="/settings#tablebase-heading" className="text-caption font-semibold text-brass-text hover:underline">
              Custom / remote folder
            </Link>
          </div>
        )}
        {status.tablebases.download.state !== "idle" && (
          <p className={`mt-2 text-caption ${status.tablebases.download.state === "error" ? "text-blunder" : "text-ink-soft"}`}>
            {status.tablebases.download.note}
          </p>
        )}
      </div>

      {/* 3. Lichess Puzzle Database */}
      <div className={card}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="flex items-center gap-2 text-body font-semibold">
            <Puzzle aria-hidden className="size-4 text-ink-soft" />
            Lichess puzzle database
          </p>
          {badge(status.puzzles.count >= 10_000, `${fmt.format(status.puzzles.count)} puzzles loaded`, `${fmt.format(status.puzzles.count)} starter puzzles`)}
        </div>
        <p className="mt-1.5 text-small text-ink-soft">
          For the full 6.2M-puzzle offline bank (themes, openings, exact rating matching), download{" "}
          <Ext href="https://database.lichess.org/#puzzles">lichess_db_puzzle.csv.zst</Ext> (~310 MB) into{" "}
          <code className="rounded-[4px] bg-surface-sunk px-1 py-0.5 font-mono text-caption">data-src/puzzles/</code> and run{" "}
          <code className="rounded-[4px] bg-surface-sunk px-1 py-0.5 font-mono text-caption">npm run puzzles:import</code>.
        </p>
      </div>

      {/* 4. Reference Game Databases */}
      <div className={card}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="flex items-center gap-2 text-body font-semibold">
            <Database aria-hidden className="size-4 text-ink-soft" />
            Reference game databases
          </p>
          {badge(status.databases.count > 0, `${status.databases.count} DB · ${fmt.format(status.databases.totalGames)} games`, "Optional")}
        </div>
        <p className="mt-1.5 text-small text-ink-soft">
          Powers master explorer trees, player lookup, and Guess the Move. Download free PGN collections from{" "}
          <Ext href="https://lumbrasgigabase.com/">Lumbra&apos;s Gigabase</Ext> or <Ext href="https://database.lichess.org/">Lichess Database</Ext>, then import them on{" "}
          <Link href="/games/databases" className="font-semibold text-brass-text hover:underline">
            Databases
          </Link>
          .
        </p>
      </div>

      {/* 5. Polyglot Opening Books */}
      <div className={card}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="flex items-center gap-2 text-body font-semibold">
            <BookOpen aria-hidden className="size-4 text-ink-soft" />
            Polyglot opening books (.bin)
          </p>
          {badge(status.books.count > 0, `${status.books.count} book${status.books.count === 1 ? "" : "s"} linked`, "Optional")}
        </div>
        <p className="mt-1.5 text-small text-ink-soft">
          Shows instant book moves on the analysis board and lets practice opponents play realistic theory. Free Polyglot books are available on GitHub at{" "}
          <Ext href="https://github.com/ChrisWhittington/polyglot-books">ChrisWhittington/polyglot-books</Ext>.
        </p>
        <form
          className="mt-3 flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!bookPath.trim()) return;
            void act("book", { action: "addBook", path: bookPath.trim() }, "Opening book linked.").then(() => setBookPath(""));
          }}
        >
          <input
            value={bookPath}
            onChange={(e) => setBookPath(e.target.value)}
            placeholder="Full path to a .bin book file on the Bastion host"
            spellCheck={false}
            className="h-9 min-w-0 flex-1 rounded-control border border-line bg-paper px-3 font-mono text-caption outline-none focus:border-brass"
          />
          <Button type="submit" variant="secondary" disabled={!bookPath.trim() || busyKey !== null}>
            {busyKey === "book" ? "Adding…" : "Add book"}
          </Button>
        </form>
        {message?.key === "book" && <p className={`mt-1.5 text-caption ${message.ok ? "text-good" : "text-blunder"}`}>{message.text}</p>}
      </div>

      {/* 6. Maia-3 Human-Like Opponent */}
      <div className={card}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="flex items-center gap-2 text-body font-semibold">
            <Sparkles aria-hidden className="size-4 text-ink-soft" />
            Maia-3 human-like opponent
          </p>
          {badge(status.maia.available, status.maia.hasRemote ? "Remote GPU server" : `Local (${status.maia.model})`, "Optional")}
        </div>
        <p className="mt-1.5 text-small text-ink-soft">
          Adds rating-calibrated human move predictions and practice opponents. Install{" "}
          <Ext href="https://github.com/CSSLab/maia-chess">Maia-3</Ext> locally (CPU works for 5M/23M) or run{" "}
          <code className="rounded-[4px] bg-surface-sunk px-1 py-0.5 font-mono text-caption">scripts/maia-server.py --http</code> on a GPU PC and link it in{" "}
          <Link href="/settings#maia-heading" className="font-semibold text-brass-text hover:underline">
            Settings → Maia
          </Link>
          .
        </p>
      </div>

      {/* 7. Optional API Keys */}
      <div className={card}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="flex items-center gap-2 text-body font-semibold">
            <KeyRound aria-hidden className="size-4 text-ink-soft" />
            API keys (Coach, Lichess, Watch)
          </p>
          {badge(
            status.apis.coach || status.apis.lichess || status.apis.youtube || status.apis.twitch,
            `${[status.apis.coach && "Coach", status.apis.lichess && "Lichess", status.apis.youtube && "YouTube", status.apis.twitch && "Twitch"].filter(Boolean).join(", ")}`,
            "All optional",
          )}
        </div>
        <p className="mt-1.5 text-small text-ink-soft">
          Keys stay on your machine only and never leave in backups:
        </p>
        <ul className="mt-2 flex flex-col gap-1 text-small text-ink-soft">
          <li>
            • <span className="font-medium text-ink">AI Coach:</span> bring your own key from{" "}
            <Ext href="https://aistudio.google.com/apikey">Google AI Studio (Gemini)</Ext> or{" "}
            <Ext href="https://console.anthropic.com/">Anthropic (Claude)</Ext> →{" "}
            <Link href="/settings#coach-heading" className="font-semibold text-brass-text hover:underline">
              Settings → Coach
            </Link>
          </li>
          <li>
            • <span className="font-medium text-ink">Lichess Explorer:</span> free personal token from{" "}
            <Ext href="https://lichess.org/account/oauth/token">lichess.org</Ext> →{" "}
            <Link href="/settings#lichess-heading" className="font-semibold text-brass-text hover:underline">
              Settings → Lichess
            </Link>
          </li>
          <li>
            • <span className="font-medium text-ink">Chess TV &amp; Videos:</span> optional YouTube / Twitch credentials →{" "}
            <Link href="/settings#advanced" className="font-semibold text-brass-text hover:underline">
              Settings → Advanced
            </Link>
          </li>
        </ul>
      </div>
    </div>
  );
}
