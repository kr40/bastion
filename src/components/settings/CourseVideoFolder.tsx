"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { FIELD_LABEL } from "@/components/ui/Text";
import { hostLabel, useHostInfo } from "@/lib/host";

/** Editable video folder override for one video course in Settings → My courses. */
export function CourseVideoFolder({
  courseId,
  initialDir,
  initialFound,
  initialOverride,
}: {
  courseId: string;
  initialDir: string | null;
  initialFound: boolean;
  initialOverride: boolean;
}) {
  const host = hostLabel(useHostInfo());
  const [savedDir, setSavedDir] = useState(initialDir ?? "");
  const [dir, setDir] = useState(initialDir ?? "");
  const [found, setFound] = useState(initialFound);
  const [override, setOverride] = useState(initialOverride);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (nextDir: string) => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/courses", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "videoDir", id: courseId, dir: nextDir }),
      });
      const data = (await res.json().catch(() => ({}))) as { videoDir?: string | null; found?: boolean; override?: boolean; error?: string };
      if (!res.ok) throw new Error(data.error ?? "Couldn't save folder.");
      const v = data.videoDir ?? "";
      setSavedDir(v);
      setDir(v);
      setFound(Boolean(data.found));
      setOverride(Boolean(data.override));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      className="mt-2.5 rounded-control border border-line bg-surface-sunk/40 p-3"
      onSubmit={(e) => {
        e.preventDefault();
        void submit(dir);
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor={`video-dir-${courseId}`} className={FIELD_LABEL}>
          Video folder (path on {host})
        </label>
        <span className={`text-caption font-medium ${found ? "text-good" : "text-inaccuracy"}`}>
          {found ? "Videos found" : "Videos not found at this path"}
        </span>
      </div>
      <div className="mt-1.5 flex flex-wrap gap-2">
        <input
          id={`video-dir-${courseId}`}
          value={dir}
          onChange={(e) => setDir(e.target.value)}
          placeholder="/path/to/videos/course"
          spellCheck={false}
          className="h-9 min-w-0 flex-1 rounded-control border border-line-strong bg-paper px-3 font-mono text-caption outline-none focus:border-brass"
        />
        <Button type="submit" variant="secondary" disabled={busy || dir.trim() === savedDir}>
          {busy ? "Saving…" : "Save"}
        </Button>
        {override && (
          <Button type="button" variant="quiet" disabled={busy} onClick={() => void submit("")}>
            Reset
          </Button>
        )}
      </div>
      {error && <p className="mt-1.5 text-caption text-blunder">{error}</p>}
    </form>
  );
}
