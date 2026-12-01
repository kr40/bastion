"use client";

import { Download, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { FIELD_LABEL, GROUP_HEAD } from "@/components/ui/Text";

type Pending = { name: string; exportedAt: string; counts: Record<string, number>; data: unknown };

const LABEL: Record<string, string> = {
  games: "games",
  repertoire: "repertoire moves",
  srs_cards: "review cards",
  lesson_progress: "finished lessons",
  puzzle_attempts: "puzzle attempts",
  coach_threads: "coach conversations",
};

function DownloadLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a
      href={href}
      download
      className="inline-flex h-10 items-center gap-2 rounded-control border border-line-strong bg-surface px-4 text-small font-semibold text-ink hover:border-ink-soft"
    >
      <Download aria-hidden className="size-4" />
      {children}
    </a>
  );
}

/** Download a backup or your games, restore a backup, and move a repertoire in or out as PGN. */
export function DataPanel() {
  const restoreInput = useRef<HTMLInputElement>(null);
  const repInput = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [repSide, setRepSide] = useState<"white" | "black">("white");
  const [message, setMessage] = useState<{ tone: "good" | "bad"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const readBackup = async (file: File) => {
    setMessage(null);
    try {
      const data = JSON.parse(await file.text()) as { app?: string; exportedAt?: string; tables?: Record<string, unknown[]> };
      if (data.app !== "outpost" || !data.tables) throw new Error();
      const counts = Object.fromEntries(Object.entries(data.tables).map(([k, v]) => [k, Array.isArray(v) ? v.length : 0]));
      setPending({ name: file.name, exportedAt: data.exportedAt ?? "", counts, data });
    } catch {
      setMessage({ tone: "bad", text: "That file isn't a Bastion backup." });
    }
  };

  const restore = async () => {
    if (!pending) return;
    setBusy(true);
    const res = await fetch("/api/backup", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ restore: pending.data }) }).catch(() => null);
    const j = (await res?.json().catch(() => ({}))) as { error?: string; restored?: Record<string, number> };
    setBusy(false);
    setPending(null);
    setMessage(res?.ok ? { tone: "good", text: `Restored ${j.restored?.games ?? 0} games and everything else from the backup.` } : { tone: "bad", text: j.error ?? "Couldn't restore that backup." });
  };

  const importRepertoire = async (file: File) => {
    setMessage(null);
    setBusy(true);
    const res = await fetch("/api/backup", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ repertoirePgn: await file.text(), side: repSide }),
    }).catch(() => null);
    const j = (await res?.json().catch(() => ({}))) as { error?: string; added?: number; kept?: number; games?: number };
    setBusy(false);
    setMessage(
      res?.ok
        ? {
            tone: "good",
            text: `Added ${j.added} ${j.added === 1 ? "move" : "moves"} from ${j.games} ${j.games === 1 ? "line" : "lines"} to your ${repSide} repertoire.${j.kept ? ` ${j.kept} lines disagreed with moves you'd already chosen; yours were kept.` : ""}`,
          }
        : { tone: "bad", text: j.error ?? "Couldn't read that PGN." },
    );
  };

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h3 className={GROUP_HEAD}>Back up</h3>
        <p className="mt-1 max-w-[60ch] text-small text-ink-soft">
          One file with your games, lessons, repertoire, reviews, puzzle history, coach conversations and settings. API keys, tokens
          and engine servers are left out.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <DownloadLink href="/api/backup?what=backup">Download a backup</DownloadLink>
          <DownloadLink href="/api/backup?what=games">Download your games (PGN)</DownloadLink>
        </div>
      </div>

      <div>
        <h3 className={GROUP_HEAD}>Restore</h3>
        <p className="mt-1 max-w-[60ch] text-small text-ink-soft">Replaces what&apos;s in the app with a backup. Your keys and engine servers stay as they are.</p>
        <input
          ref={restoreInput}
          type="file"
          accept="application/json,.json"
          className="sr-only"
          aria-label="Choose a backup file"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void readBackup(f);
            e.target.value = "";
          }}
        />
        {pending ? (
          <div className="mt-3 max-w-xl rounded-panel border border-blunder/40 bg-surface p-4">
            <p className="text-body font-semibold">Replace everything with this backup?</p>
            <p className="mt-1 text-small text-ink-soft">
              {pending.name}
              {pending.exportedAt ? `, made ${new Date(pending.exportedAt).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}` : ""}.{" "}
              It has{" "}
              {Object.entries(LABEL)
                .filter(([k]) => pending.counts[k])
                .map(([k, l]) => `${pending.counts[k]} ${l}`)
                .join(", ") || "no data"}
              . What&apos;s in the app now is replaced and can&apos;t be brought back, unless you download a backup first.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button variant="primary" onClick={() => void restore()} disabled={busy}>
                {busy ? "Restoring…" : "Replace my data"}
              </Button>
              <Button variant="quiet" onClick={() => setPending(null)}>
                Cancel
              </Button>
            </div>
          </div>
        ) : (
          <div className="mt-3">
            <Button variant="secondary" onClick={() => restoreInput.current?.click()} icon={<Upload aria-hidden className="size-4" />}>
              Restore from a backup
            </Button>
          </div>
        )}
      </div>

      <div>
        <h3 className={GROUP_HEAD}>Repertoire as PGN</h3>
        <p className="mt-1 max-w-[60ch] text-small text-ink-soft">
          Export one game per line you&apos;ve prepared, or import lines from another tool. Imported moves never replace ones you&apos;ve
          chosen.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <label htmlFor="rep-side" className={FIELD_LABEL}>
            Color
          </label>
          <select
            id="rep-side"
            value={repSide}
            onChange={(e) => setRepSide(e.target.value as "white" | "black")}
            className="h-10 rounded-control border border-line-strong bg-paper px-3 text-small outline-none focus:border-brass"
          >
            <option value="white">White</option>
            <option value="black">Black</option>
          </select>
          <DownloadLink href={`/api/backup?what=repertoire&side=${repSide}`}>Export</DownloadLink>
          <input
            ref={repInput}
            type="file"
            accept=".pgn,text/plain,application/x-chess-pgn"
            className="sr-only"
            aria-label="Choose a PGN file to import"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void importRepertoire(f);
              e.target.value = "";
            }}
          />
          <Button variant="secondary" onClick={() => repInput.current?.click()} disabled={busy} icon={<Upload aria-hidden className="size-4" />}>
            Import
          </Button>
        </div>
      </div>

      {message && (
        <p role="status" className={`text-small ${message.tone === "good" ? "text-good" : "text-blunder"}`}>
          {message.text}
        </p>
      )}
    </div>
  );
}
