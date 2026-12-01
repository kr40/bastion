"use client";

import { useState } from "react";
import type { Opening } from "@/lib/openings/types";
import { ChapterPlayer } from "./ChapterPlayer";

/** A quick run through every chapter before a game. Nothing is saved. */
export function WarmUp({ opening }: { opening: Opening }) {
  const [i, setI] = useState(0);
  const chapters = opening.chapters;
  const next = chapters[i + 1] ?? null;
  return (
    <ChapterPlayer
      key={chapters[i].id}
      opening={opening}
      chapter={chapters[i]}
      nextChapter={next}
      warmUp={{ position: i + 1, total: chapters.length, onNext: next ? () => setI(i + 1) : null }}
    />
  );
}
