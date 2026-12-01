"use client";

import { useEffect, useState } from "react";
import { Switch } from "@/components/ui/Switch";

/** A switch for something read from the internet, kept by the app's server. */
function InternetSwitch({ api, label, hint }: { api: string; label: string; hint: string }) {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    fetch(api)
      .then((r) => r.json())
      .then((j: { enabled: boolean }) => live && setEnabled(j.enabled))
      .catch(() => live && setEnabled(true));
    return () => {
      live = false;
    };
  }, [api]);
  if (enabled === null) return <div className="skeleton h-12 w-full" />;
  return (
      <Switch
        checked={enabled}
        onChange={async (v) => {
          setEnabled(v);
          await fetch(api, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ enabled: v }) }).catch(() => null);
        }}
        label={label}
        hint={hint}
      />
  );
}

/** What the app reads from the internet beside your games: events and news, and Chess.com's public profiles. */
export function NewsSwitch() {
  return (
    <div className="divide-y divide-line border-y border-line">
      <InternetSwitch api="/api/news" label="Events and news" hint="Tournaments being played, live boards and the latest headlines, read from Lichess and the sites' public feeds. Nothing of yours is sent" />
      <InternetSwitch api="/api/site" label="Pictures and ratings from Chess.com" hint="Players' pictures, titles and flags on the board, your official ratings and your daily games to move. Only usernames are sent, to Chess.com" />
    </div>
  );
}
