"use client";

import { useCallback } from "react";
import { BlunderCheck, type CheckPosition } from "@/components/train/BlunderCheck";
import type { SkillTest } from "@/data/path";
import type { Color } from "@/lib/chess/types";
import { RepertoireTest } from "./RepertoireTest";
import { SkillMate } from "./SkillMate";

/** One skill test you take, recording each try (PLAN-3 phase 31). */
export function TakeTest({ test, positions = [], lines = [] }: { test: SkillTest; positions?: CheckPosition[]; lines?: { side: Color; ucis: string[] }[] }) {
  const record = useCallback(
    (passed: boolean, last: string) => {
      void fetch("/api/path", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "test", id: test.id, passed, last }) }).catch(() => {});
    },
    [test.id],
  );
  if (test.kind === "mate") return <SkillMate fen={test.fen} seconds={test.seconds} maxMoves={test.maxMoves} onResult={record} />;
  if (test.kind === "repertoire") return <RepertoireTest lines={lines} onResult={record} />;
  if (test.kind === "safety")
    return (
      <BlunderCheck
        positions={positions}
        test
        need={test.need}
        onFinish={(r) => record(r.perfect >= test.need, `${r.perfect} of ${r.positions} complete (${test.need} needed)`)}
      />
    );
  return null;
}
