"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Switch } from "@/components/ui/Switch";
import { timeOfDay } from "@/lib/region";

interface Status {
  enabled: boolean | null;
  accounts: { chesscom?: string; lichess?: string };
  lastSyncAt: number | null;
}

/** Whether new games are fetched from your accounts when Bastion opens. */
export function SyncPanel() {
  const [s, setS] = useState<Status | null>(null);
  // The 12-hour or 24-hour clock chosen under "Where you are".
  const [clock, setClock] = useState<"12" | "24">("24");

  useEffect(() => {
    fetch("/api/sync")
      .then((r) => r.json())
      .then(setS)
      .catch(() => {});
    fetch("/api/region")
      .then((r) => r.json())
      .then((r: { clock?: "12" | "24" } | null) => setClock(r?.clock === "12" ? "12" : "24"))
      .catch(() => {});
  }, []);

  if (!s) return <p className="text-small text-ink-soft">Loading…</p>;
  const names = [s.accounts.chesscom && `${s.accounts.chesscom} on Chess.com`, s.accounts.lichess && `${s.accounts.lichess} on Lichess`].filter(Boolean);

  return (
    <div>
      <div className="border-y border-line">
        <Switch
          checked={s.enabled === true}
          onChange={async (v) => {
            setS({ ...s, enabled: v });
            const r = await fetch("/api/sync", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: v ? "enable" : "disable" }) });
            if (r.ok) setS(await r.json());
          }}
          label="Fetch new games when Bastion opens"
          hint="At most every 10 minutes. Each new game is analyzed, its mistakes become cards, and it waits for you on Today"
        />
      </div>
      <p className="mt-2 text-small text-ink-soft">
        {names.length ? `From ${names.join(" and ")}.` : "No accounts saved yet."}{" "}
        <Link href="/games" className="font-semibold text-brass-text underline-offset-2 hover:underline">
          {names.length ? "Change accounts on the games page" : "Connect one on the games page"}
        </Link>
        {s.lastSyncAt ? `. Last fetched ${new Date(s.lastSyncAt).toLocaleString("en-GB", { day: "numeric", month: "short", ...timeOfDay({ clock }) })}.` : "."}
      </p>
    </div>
  );
}
