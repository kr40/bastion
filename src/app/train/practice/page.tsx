import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { PracticeGame, STANDARD_START, type Spar, type StartOption } from "@/components/train/PracticeGame";
import { OPENINGS } from "@/data/openings";
import { START_FEN, replaySan, sideToMove, validateFen } from "@/lib/chess/position";
import { getBookSettings } from "@/server/books";
import { getGate } from "@/server/habits";
import { maiaAvailable } from "@/server/maia";
import { playerRating } from "@/server/profile";

export const metadata: Metadata = { title: "Practice game" };

const numbered = (sans: string[]) => sans.map((s, i) => `${i % 2 === 0 ? `${i / 2 + 1}.` : ""}${s}`).join(" ");

function startOptions(): StartOption[] {
  const library = OPENINGS.filter((o) => o.category !== "trap").map((o) => ({
    id: o.slug,
    label: o.name,
    fen: replaySan(START_FEN, o.tabiya).at(-1)!.fen,
    side: o.side,
    moves: numbered(o.tabiya),
  }));
  return [STANDARD_START, ...library];
}

type Search = { fen?: string; side?: string; spar?: string; goal?: string; title?: string };

async function Practice({ searchParams }: { searchParams: Promise<Search> }) {
  await connection();
  const { fen, side, spar, goal, title } = await searchParams;
  const rating = await playerRating().catch(() => null);
  let initial: StartOption | null = null;
  if (fen) {
    const v = validateFen(fen);
    if (!("error" in v)) {
      const you = side === "white" || side === "black" ? side : sideToMove(v.fen);
      initial = { id: "custom", label: title ? title.slice(0, 120) : "The position you came from", fen: v.fen, side: you, moves: "" };
    }
  }
  const { books, practice } = await getBookSettings().catch(() => ({ books: [], practice: null }));
  // A sparring position (PLAN-3 phase 28): its source and goal come along so the result is recorded.
  const sparGoal: Spar["goal"] = goal === "draw" || goal === "good" ? goal : "win";
  const sparring: Spar | null = initial && spar && /^[a-z]+:[A-Za-z0-9_:.-]{1,100}$/.test(spar) ? { source: spar, goal: sparGoal, title: title?.slice(0, 120) ?? "Sparring position" } : null;
  return <PracticeGame starts={startOptions()} yourRating={rating} initial={initial} books={books.map((b) => ({ id: b.id, name: b.name }))} defaultBook={sparring ? null : practice} spar={sparring} maia={await maiaAvailable()} gate={await getGate().then((g) => ({ enabled: g.enabled, frequency: g.frequency }))} />;
}

export default function Page({ searchParams }: PageProps<"/train/practice">) {
  return (
    <Suspense fallback={<div className="skeleton mx-auto h-96 max-w-[760px]" />}>
      <Practice searchParams={searchParams as Promise<Search>} />
    </Suspense>
  );
}
