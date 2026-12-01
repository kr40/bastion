"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { MoveText } from "@/components/board/MoveText";
import { uciToSan } from "@/lib/chess/position";

interface MaiaResp {
  moves?: { uci: string; p: number; wdl: [number, number, number] }[];
  elo?: number;
  error?: string;
}

const LEVELS = [0, 600, 800, 1000, 1200, 1500, 1800, 2200];

/**
 * What players at a rating play here, from Maia-3 (PLAN-3 phase 29): a model of
 * human moves, not a database, so it answers in any position, including ones
 * no game has reached. `start` and `moves` are the game so far, so Maia sees
 * how the position came about.
 */
export function MaiaTable({
  fen,
  start,
  moves,
  onPlay,
}: {
  fen: string;
  start: string;
  moves: string[];
  onPlay: (uci: string) => void;
}) {
  const [level, setLevel] = useState(0);
  const q = new URLSearchParams({
    fen: start,
    moves: moves.join(","),
    top: "8",
  });
  if (level) q.set("elo", String(level));
  const key = q.toString();
  const [state, setState] = useState<{ key: string; data: MaiaResp } | null>(
    null,
  );

  useEffect(() => {
    let live = true;
    fetch(`/api/maia?${key}`)
      .then((r) => r.json() as Promise<MaiaResp>)
      .catch((): MaiaResp => ({ error: "Couldn't reach Maia." }))
      .then((data) => {
        if (live) setState({ key, data });
      });
    return () => {
      live = false;
    };
  }, [key]);

  const data = state?.key === key ? state.data : null;
  const picker = (
    <label className="flex items-center gap-2 text-caption text-ink-soft">
      Players rated
      <select
        value={level}
        onChange={(e) => setLevel(Number(e.target.value))}
        className="h-8 rounded-control border border-line bg-surface px-2 text-small text-ink"
      >
        {LEVELS.map((l) => (
          <option key={l} value={l}>
            {l
              ? `about ${l}`
              : data?.elo && !level
                ? `like you (${data.elo})`
                : "like you"}
          </option>
        ))}
      </select>
    </label>
  );

  if (!data)
    return (
      <p className="py-3 text-small text-ink-soft">
        Asking Maia… (the first question after starting takes a few seconds)
      </p>
    );
  if (data.error || !data.moves)
    return (
      <p className="py-3 text-small text-ink-soft">
        {data.error ?? "Maia didn't answer."}{" "}
        <Link
          href="/settings#maia-heading"
          className="font-semibold text-brass-text underline-offset-2 hover:underline"
        >
          Maia in Settings
        </Link>
      </p>
    );
  if (!data.moves.length)
    return (
      <p className="py-3 text-small text-ink-soft">
        No moves here: the game is over.
      </p>
    );
  const mover = fen.split(" ")[1] === "w" ? 0 : 1;
  return (
    <>
      <div className="mb-2">{picker}</div>
      <div className="overflow-hidden rounded-panel border border-line bg-surface">
        <table className="w-full text-small">
          <thead>
            <tr className="border-b border-line bg-surface-sunk/60 text-caption text-ink-soft">
              <th scope="col" className="py-1.5 pl-2.5 text-left font-semibold">
                Move
              </th>
              <th scope="col" className="py-1.5 text-right font-semibold">
                Played by
              </th>
              <th scope="col" className="w-2/5 py-1.5 pl-4 pr-2.5 text-left font-semibold">
                How it tends to go for them
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {data.moves.map((m) => {
              const [w, d, l] = m.wdl;
              const total = w + d + l || 1;
              return (
                <tr key={m.uci} className="transition-colors hover:bg-surface-sunk">
                  <td className="py-0.5 pl-1.5">
                    <button
                      type="button"
                      onClick={() => onPlay(m.uci)}
                      className="rounded-[4px] px-1.5 py-1 font-semibold hover:bg-surface-sunk"
                    >
                      <MoveText san={uciToSan(fen, m.uci) ?? m.uci} />
                    </button>
                  </td>
                  <td className="tabular py-0.5 text-right">
                    {m.p >= 0.005 ? `${Math.round(m.p * 100)}%` : "under 1%"}
                  </td>
                  <td className="py-0.5 pl-4 pr-2.5">
                    <span className="sr-only">
                      Wins {Math.round((w / total) * 100)}%, draws{" "}
                      {Math.round((d / total) * 100)}%, losses{" "}
                      {Math.round((l / total) * 100)}% for the player making it.
                    </span>
                    <span
                      aria-hidden
                      className="flex h-2.5 overflow-hidden rounded-full bg-surface-sunk"
                      title={`Win ${Math.round((w / total) * 100)}%, draw ${Math.round((d / total) * 100)}%, loss ${Math.round((l / total) * 100)}%`}
                    >
                      <span
                        className="bg-good"
                        style={{ width: `${(w / total) * 100}%` }}
                      />
                      <span
                        className="bg-ink-faint"
                        style={{ width: `${(d / total) * 100}%` }}
                      />
                      <span
                        className="bg-blunder"
                        style={{ width: `${(l / total) * 100}%` }}
                      />
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-1 text-caption text-ink-soft">
        Maia-3&apos;s prediction of what {mover === 0 ? "White" : "Black"} plays
        at that rating, and how such games tend to end for the player making the
        move. It models people, so the most popular move can be a mistake.
      </p>
    </>
  );
}
