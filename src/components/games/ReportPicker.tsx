"use client";

import { Search } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { parsePosition } from "@/lib/chess/parse-position";
import { FIELD_LABEL } from "@/components/ui/Text";

/** Choose a position for the opening report: type moves or a FEN, or pick one of the library's openings. */
export function ReportPicker({ openings }: { openings: { name: string; moves: string; fen: string }[] }) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="mt-6">
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          const r = parsePosition(text);
          if ("error" in r) return setError(r.error);
          router.push(`/games/databases/report?fen=${encodeURIComponent(r.fen)}`);
        }}
      >
        <label className={`min-w-[16rem] flex-1 ${FIELD_LABEL}`}>
          Moves or a FEN
          <input
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setError(null);
            }}
            placeholder="1.e4 c5 2.Nf3 d6"
            spellCheck={false}
            className="mt-1.5 h-11 w-full rounded-control border border-line-strong bg-paper px-3 font-normal outline-none focus:border-brass"
          />
        </label>
        <Button type="submit" variant="primary" icon={<Search aria-hidden className="size-4" />}>
          Open the report
        </Button>
      </form>
      {error && <p className="mt-2 text-small text-blunder">{error}</p>}
      <h2 className="mt-8 text-h3">Or start from an opening</h2>
      <ul className="mt-2 grid grid-cols-1 gap-x-6 border-t border-line sm:grid-cols-2">
        {openings.map((o) => (
          <li key={o.name} className="min-w-0 border-b border-line">
            <Link href={`/games/databases/report?fen=${encodeURIComponent(o.fen)}`} title={`${o.name}: ${o.moves}`} className="flex flex-col gap-0.5 px-1 py-2 hover:bg-surface-sunk">
              <span className="font-semibold leading-snug">{o.name}</span>
              <span className="chess-mono line-clamp-2 text-caption leading-snug text-ink-soft">{o.moves}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
