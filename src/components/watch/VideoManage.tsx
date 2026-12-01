"use client";

import { Plus, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/Button";

const field = "h-10 min-w-0 flex-1 rounded-control border border-line-strong bg-paper px-3 text-small outline-none focus:border-brass";

/**
 * Adding to the Videos page: a channel to follow, or a series to keep. Typed (a handle, an address,
 * a name) or chosen from the suggestions. What YouTube found is on the page as soon as it is added.
 */
export function VideoManage({ kind, suggestions }: { kind: "follow" | "series"; suggestions: { label: string; value: string }[] }) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const add = async (value: string) => {
    setBusy(value);
    setError(null);
    const res = await fetch("/api/youtube", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ [kind]: value }) }).catch(() => null);
    const j = (await res?.json().catch(() => ({}))) as { error?: string };
    setBusy(null);
    if (!res?.ok) return setError(j.error ?? "That couldn't be added.");
    setText("");
    router.refresh();
  };

  return (
    <div>
      <form
        className="flex max-w-xl gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim()) void add(text);
        }}
      >
        <input value={text} onChange={(e) => setText(e.target.value)} aria-label={kind === "follow" ? "A channel's handle, address or name" : "A playlist's address, or words to look for"} placeholder={kind === "follow" ? "@handle, address or name" : "A playlist's address, or what to look for"} className={field} />
        <Button variant="secondary" disabled={busy !== null || !text.trim()} icon={<Plus aria-hidden className="size-4" />}>
          {kind === "follow" ? "Follow" : "Add"}
        </Button>
      </form>
      {suggestions.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-2">
          {suggestions.map((s) => (
            <li key={s.value}>
              <button type="button" disabled={busy !== null} onClick={() => void add(s.value)} className="inline-flex h-8 items-center gap-1.5 rounded-full border border-line-strong px-3 text-small hover:border-ink-soft disabled:opacity-50">
                <Plus aria-hidden className="size-3.5" />
                {busy === s.value ? "Looking it up…" : s.label}
              </button>
            </li>
          ))}
        </ul>
      )}
      {error && (
        <p role="alert" className="mt-2 text-small text-blunder">
          {error}
        </p>
      )}
    </div>
  );
}

/** The small cross that unfollows a channel or removes a series. */
export function VideoRemove({ kind, id, label }: { kind: "unfollow" | "removeSeries"; id: string; label: string }) {
  const router = useRouter();
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={async () => {
        await fetch("/api/youtube", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ [kind]: id }) }).catch(() => null);
        router.refresh();
      }}
      className="grid size-7 shrink-0 place-items-center rounded-control text-ink-soft hover:bg-surface-sunk hover:text-ink"
    >
      <X aria-hidden className="size-4" />
    </button>
  );
}
