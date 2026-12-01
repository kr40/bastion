"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { StyleTag } from "@/lib/insights/profile";
import { FIELD_LABEL } from "@/components/ui/Text";

const OPTIONS: { id: StyleTag | "measured"; label: string }[] = [
  { id: "measured", label: "Use what my games show" },
  { id: "attacking", label: "Attacking" },
  { id: "balanced", label: "Balanced" },
  { id: "solid", label: "Solid" },
];

/** Your style as you see it. It overrides the measured one for recommendations. */
export function StyleOverride({ override }: { override: StyleTag | null }) {
  const router = useRouter();
  const [value, setValue] = useState<StyleTag | "measured">(override ?? "measured");
  const [busy, setBusy] = useState(false);
  return (
    <div>
      <label htmlFor="style-override" className={`block ${FIELD_LABEL}`}>
        How you want to play
      </label>
      <select
        id="style-override"
        value={value}
        disabled={busy}
        onChange={async (e) => {
          const v = e.target.value as StyleTag | "measured";
          setValue(v);
          setBusy(true);
          await fetch("/api/insights", {
            method: "PUT",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ style: v === "measured" ? null : v }),
          }).catch(() => {});
          setBusy(false);
          router.refresh();
        }}
        className="mt-1.5 h-11 w-full max-w-xs rounded-control border border-line-strong bg-paper px-3 text-body outline-none focus:border-brass"
      >
        {OPTIONS.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ))}
      </select>
      <p className="mt-1.5 text-small text-ink-soft">Opening suggestions follow this.</p>
    </div>
  );
}
