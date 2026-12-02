"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { postJson } from "@/lib/http";

const BUDGETS = [
  { value: "15", label: "15 min" },
  { value: "30", label: "30 min" },
  { value: "45", label: "45 min" },
] as const;

/** How long you want to train today: the queue grows or shrinks to fit. */
export function BudgetPicker({
  value,
  onSelect,
  fullWidth = false,
  className = "",
}: {
  value: 15 | 30 | 45;
  onSelect?: (m: 15 | 30 | 45) => void;
  fullWidth?: boolean;
  className?: string;
}) {
  const router = useRouter();
  const [local, setLocal] = useState(value);
  const chosen = onSelect ? value : local;
  const abortRef = useRef<AbortController | null>(null);

  return (
    <SegmentedControl
      label="Time for today"
      value={String(chosen) as "15" | "30" | "45"}
      options={BUDGETS}
      fullWidth={fullWidth}
      className={`shrink-0 ${className}`}
      onChange={async (v) => {
        const m = Number(v) as 15 | 30 | 45;
        if (m === chosen) return;
        if (onSelect) return onSelect(m);
        setLocal(m);
        abortRef.current?.abort();
        const ctrl = new AbortController();
        abortRef.current = ctrl;
        try {
          const res = await postJson("/api/today", { budget: m }, { signal: ctrl.signal });
          if (res.ok) router.refresh();
        } catch {}
      }}
    />
  );
}
