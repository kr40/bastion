"use client";

import { Check, Search, Upload } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { SegmentedControl } from "@/components/ui/SegmentedControl";

export interface OnboardingOpening {
  slug: string;
  name: string;
  side: "white" | "black";
  category: string;
  theory: string;
  tagline: string;
}

/**
 * Repertoire picker for experienced (1200+) players during onboarding:
 * choose any openings you play or want to learn from Bastion's library,
 * or import an existing White/Black PGN repertoire right away.
 */
export function RepertoirePicker({
  openings,
  selected,
  onToggle,
  onPgnImported,
}: {
  openings: OnboardingOpening[];
  selected: Set<string>;
  onToggle: (slug: string) => void;
  onPgnImported: (summary: string) => void;
}) {
  const [mode, setMode] = useState<"pick" | "pgn">("pick");
  const [side, setSide] = useState<"white" | "black">("white");
  const [query, setQuery] = useState("");
  const [pgnSide, setPgnSide] = useState<"white" | "black">("white");
  const [pgn, setPgn] = useState("");
  const [pgnBusy, setPgnBusy] = useState(false);
  const [pgnNote, setPgnNote] = useState<{ ok: boolean; text: string } | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return openings
      .filter((o) => o.side === side && (!q || o.name.toLowerCase().includes(q) || o.category.toLowerCase().includes(q) || o.tagline.toLowerCase().includes(q)))
      .slice(0, q ? 40 : 18);
  }, [openings, side, query]);

  const importPgn = async () => {
    if (!pgn.trim()) return;
    setPgnBusy(true);
    setPgnNote(null);
    try {
      const res = await fetch("/api/repertoire", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "importPgn", side: pgnSide, pgn }),
      });
      const j = (await res.json().catch(() => ({}))) as { added?: number; error?: string };
      if (!res.ok) throw new Error(j.error ?? "Couldn't read that PGN.");
      const msg = `Imported ${j.added ?? 0} ${pgnSide} repertoire move${j.added === 1 ? "" : "s"}.`;
      setPgnNote({ ok: true, text: msg });
      setPgn("");
      onPgnImported(msg);
    } catch (e) {
      setPgnNote({ ok: false, text: (e as Error).message });
    } finally {
      setPgnBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <SegmentedControl
        label="How to set up your repertoire"
        value={mode}
        onChange={setMode}
        options={[
          { value: "pick", label: "Pick from Bastion's library" },
          { value: "pgn", label: "Import a PGN repertoire" },
        ]}
      />

      {mode === "pick" ? (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <SegmentedControl
              label="Side"
              value={side}
              onChange={setSide}
              options={[
                { value: "white", label: "As White" },
                { value: "black", label: "As Black" },
              ]}
            />
            <div className="relative min-w-44 flex-1">
              <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-faint" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={`Search ${side} openings (e.g. Sicilian, Ruy Lopez, London)…`}
                className="h-9 w-full rounded-control border border-line bg-paper pl-9 pr-3 text-small outline-none focus:border-brass"
              />
            </div>
          </div>

          {selected.size > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {[...selected].map((slug) => {
                const o = openings.find((x) => x.slug === slug);
                if (!o) return null;
                return (
                  <button
                    key={slug}
                    type="button"
                    onClick={() => onToggle(slug)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-brass/50 bg-brass-wash/50 px-2.5 py-1 text-caption font-medium text-ink hover:border-brass"
                    title="Click to remove"
                  >
                    <Check aria-hidden className="size-3 text-good" />
                    {o.name}
                    <span className="text-ink-faint">({o.side === "white" ? "W" : "B"})</span>
                  </button>
                );
              })}
            </div>
          )}

          <ul className="max-h-72 divide-y divide-line overflow-y-auto rounded-panel border border-line bg-surface">
            {openings.length === 0 ? (
              <li className="px-4 py-6 text-center text-small text-ink-soft">Loading openings…</li>
            ) : filtered.length === 0 ? (
              <li className="px-4 py-6 text-center text-small text-ink-soft">
                {query.trim() ? <>No openings match &ldquo;{query}&rdquo;.</> : `No ${side} openings available.`}
              </li>
            ) : (
              filtered.map((o) => {
                const on = selected.has(o.slug);
                return (
                  <li key={o.slug}>
                    <button
                      type="button"
                      onClick={() => onToggle(o.slug)}
                      className={`flex w-full items-start gap-3 px-4 py-2.5 text-left transition-colors ${on ? "bg-brass-wash/35" : "hover:bg-surface-sunk"}`}
                    >
                      <span
                        aria-hidden
                        className={`mt-0.5 grid size-4.5 shrink-0 place-items-center rounded-[4px] border ${on ? "border-brass bg-brass text-paper" : "border-line-strong bg-paper"}`}
                      >
                        {on && <Check className="size-3" strokeWidth={3} />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline gap-2">
                          <span className="text-small font-semibold text-ink">{o.name}</span>
                          <span className="text-caption text-ink-faint">{o.theory} theory</span>
                        </span>
                        <span className="mt-0.5 block truncate text-caption text-ink-soft">{o.tagline}</span>
                      </span>
                    </button>
                  </li>
                );
              })
            )}
          </ul>
          {openings.length > 0 && (
            <p className="text-caption text-ink-soft">
              {query ? `Showing ${filtered.length} matches.` : `Showing popular ${side} openings — search to browse all ${openings.filter((o) => o.side === side).length}.`}
            </p>
          )}
        </>
      ) : (
        <div className="rounded-panel border border-line bg-surface p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <SegmentedControl
              label="Repertoire side"
              value={pgnSide}
              onChange={setPgnSide}
              options={[
                { value: "white", label: "White repertoire" },
                { value: "black", label: "Black repertoire" },
              ]}
            />
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-caption font-semibold text-brass-text hover:underline">
              <Upload aria-hidden className="size-3.5" />
              Load .pgn file
              <input
                type="file"
                accept=".pgn,text/plain"
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void file.text().then(setPgn);
                }}
              />
            </label>
          </div>
          <textarea
            rows={5}
            value={pgn}
            onChange={(e) => setPgn(e.target.value)}
            placeholder="Paste a PGN from Lichess Study, Chessable, or ChessBase (variations included)…"
            spellCheck={false}
            className="mt-3 w-full rounded-control border border-line bg-paper p-3 font-mono text-caption outline-none focus:border-brass"
          />
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <Button type="button" variant="secondary" disabled={!pgn.trim() || pgnBusy} onClick={() => void importPgn()}>
              {pgnBusy ? "Importing…" : `Import ${pgnSide} PGN`}
            </Button>
            {pgnNote && <p className={`text-caption ${pgnNote.ok ? "text-good" : "text-blunder"}`}>{pgnNote.text}</p>}
          </div>
        </div>
      )}
    </div>
  );
}
