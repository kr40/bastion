"use client";

import { Plus, Target } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { GROUP_HEAD } from "@/components/ui/Text";
import type { Color } from "@/lib/chess/types";

interface Gap {
  fen: string;
  line: string[];
  reach: number;
  reply: string;
  answers?: { uci: string; san: string; games: number; score: number }[];
}

interface Coverage {
  coverage: number;
  gaps: Gap[];
  source: "lichess" | "masters";
  incomplete: boolean;
}

const numberedLine = (line: string[]) => line.map((san, i) => (i % 2 === 0 ? `${i / 2 + 1}.${san}` : san)).join(" ");

export function CoveragePanel({ side, set, onAdd }: { side: Color; set: string; onAdd: (fen: string, uci: string) => Promise<unknown> }) {
  const [depth, setDepth] = useState("");
  const [minShare, setMinShare] = useState("0.05");
  const [r, setR] = useState<Coverage | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const check = async () => {
    setBusy(true);
    setErr(null);
    try {
      const q = new URLSearchParams({ side, set, minShare, answers: "5" });
      if (depth) q.set("depth", depth);
      const res = await fetch(`/api/repertoire/coverage?${q}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Couldn't check coverage.");
      setR(data as Coverage);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby="cov-heading" className="rounded-panel border border-line bg-surface p-5">
      <div className="flex flex-wrap items-end gap-3">
        <h2 id="cov-heading" className="mr-auto text-h3">
          Coverage
        </h2>
        <label className="flex flex-col text-caption text-ink-soft">
          Depth
          <select value={depth} onChange={(e) => setDepth(e.target.value)} className="h-9 rounded-control border border-line-strong bg-paper px-2 text-small text-ink">
            <option value="">For your rating</option>
            {[4, 6, 8, 10, 12, 15].map((d) => (
              <option key={d} value={d}>
                {d} of your moves
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col text-caption text-ink-soft">
          Ignore replies under
          <select value={minShare} onChange={(e) => setMinShare(e.target.value)} className="h-9 rounded-control border border-line-strong bg-paper px-2 text-small text-ink">
            <option value="0.1">10% of games</option>
            <option value="0.05">5% of games</option>
            <option value="0.02">2% of games</option>
          </select>
        </label>
        <Button onClick={check} disabled={busy} icon={<Target aria-hidden className="size-4" />}>
          {busy ? "Checking…" : r ? "Check again" : "Check coverage"}
        </Button>
      </div>
      {err && <p className="mt-3 text-small text-blunder">{err}</p>}
      {r && (
        <div className="mt-4">
          <p className="text-body">
            You have an answer ready for <span className="tabular font-semibold">{Math.round(r.coverage * 100)}%</span> of the positions you&apos;re likely to
            face <span className="text-ink-soft">({r.source === "lichess" ? "players at your level" : "based on master games"})</span>.
          </p>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-line" role="img" aria-label={`${Math.round(r.coverage * 100)}% covered`}>
            <div className="h-full rounded-full bg-good" style={{ width: `${Math.round(r.coverage * 100)}%` }} />
          </div>
          {r.incomplete && <p className="mt-2 text-caption text-ink-soft">Some positions had no statistics, so this is a rough figure.</p>}
          {r.gaps.length > 0 && (
            <>
              <h3 className={`mt-5 ${GROUP_HEAD}`}>Biggest gaps</h3>
              <ol className="mt-1 flex flex-col">
                {r.gaps.map((g) => (
                  <li key={g.fen} className="border-b border-line py-2 last:border-0">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                      <span className="min-w-0 text-small">
                        {numberedLine(g.line)} <span className="text-ink-soft">and then?</span>
                      </span>
                      <span className="tabular shrink-0 text-small text-ink-soft">{Math.round(g.reach * 100)}% of games</span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      {g.answers?.map((a) => (
                        <button
                          key={a.uci}
                          onClick={async () => {
                            await onAdd(g.fen, a.uci);
                            setR((cur) => (cur ? { ...cur, gaps: cur.gaps.filter((x) => x.fen !== g.fen) } : cur));
                          }}
                          title={`Add ${a.san} to your repertoire: played in ${a.games.toLocaleString("en-US")} games, scoring ${a.score}%`}
                          className="inline-flex h-8 items-center gap-1.5 rounded-control border border-line-strong bg-paper px-2.5 text-small hover:border-ink-soft"
                        >
                          <Plus aria-hidden className="size-3.5" />
                          <b>{a.san}</b>
                          <span className="tabular text-caption text-ink-soft">{a.score}%</span>
                        </button>
                      ))}
                      <Link href={`/learn/prep/board?side=${side}&fen=${encodeURIComponent(g.fen)}`} className="text-small text-brass-text hover:underline">
                        Look on the prep board
                      </Link>
                    </div>
                  </li>
                ))}
              </ol>
            </>
          )}
        </div>
      )}
    </section>
  );
}
