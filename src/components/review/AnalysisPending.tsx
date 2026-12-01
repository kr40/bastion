"use client";

import { RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Workspace } from "@/components/workspace/Workspace";
import { BoardSkeleton } from "@/components/board/BoardSkeleton";
import { Button } from "@/components/ui/Button";

/** Shown when a game's review isn't ready yet; refreshes itself when it is. */
export function AnalysisPending({
  id,
  title,
  status,
  error,
  back,
}: {
  id: string;
  title: string;
  status: "pending" | "running" | "done" | "error" | "skipped";
  error: string | null;
  back?: { href: string; label: string };
}) {
  const router = useRouter();
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [retrying, setRetrying] = useState(false);

  useEffect(() => {
    if (status === "error" || status === "skipped") return;
    let alive = true;
    const poll = async () => {
      try {
        const res = await fetch(`/api/games?status=${encodeURIComponent(id)}`);
        const data = (await res.json()) as { analysisStatus: string | null; current: { gameId: string; done: number; total: number } | null };
        if (!alive) return;
        if (data.analysisStatus === "done" || data.analysisStatus === "error") return router.refresh();
        setProgress(data.current?.gameId === id ? data.current : null);
      } catch {}
      if (alive) setTimeout(poll, 1500);
    };
    void poll();
    return () => {
      alive = false;
    };
  }, [id, status, router]);

  return (
    <Workspace back={back ?? { href: "/games", label: "Games" }} title={title} board={<BoardSkeleton />}>
          {status === "skipped" ? (
            <div className="rounded-panel border border-line bg-surface p-5">
              <p className="font-display text-h3">This game hasn&apos;t been analyzed</p>
              <p className="mt-1 text-small text-ink-soft">Bullet games from your history are kept for your openings and statistics. Analyzing one takes a few seconds and jumps the queue.</p>
              <div className="mt-4">
                <Button
                  variant="primary"
                  disabled={retrying}
                  onClick={async () => {
                    setRetrying(true);
                    await fetch("/api/games", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "retry", ids: [id] }) });
                    router.refresh();
                  }}
                >
                  Analyze this game
                </Button>
              </div>
            </div>
          ) : status === "error" ? (
            <div className="rounded-panel border border-line bg-surface p-5">
              <p className="font-display text-h3">This game couldn&apos;t be analyzed</p>
              <p className="mt-1 text-small text-ink-soft">{error ?? "Something went wrong while analyzing it."}</p>
              <div className="mt-4">
                <Button
                  variant="primary"
                  disabled={retrying}
                  icon={<RotateCcw aria-hidden className="size-4" />}
                  onClick={async () => {
                    setRetrying(true);
                    await fetch("/api/games", {
                      method: "POST",
                      headers: { "content-type": "application/json" },
                      body: JSON.stringify({ action: "retry", ids: [id] }),
                    });
                    router.refresh();
                  }}
                >
                  Try again
                </Button>
              </div>
            </div>
          ) : (
            <div className="rounded-panel border border-line bg-surface p-5" aria-live="polite">
              <p className="font-display text-h3">Checking every move…</p>
              <p className="mt-1 text-small text-ink-soft">
                {progress
                  ? `Position ${progress.done} of ${progress.total}. This page updates by itself when it's done.`
                  : "Waiting for the games before it. This page updates by itself when it's done."}
              </p>
              <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-line" aria-hidden>
                <div
                  className="h-full rounded-full bg-brass transition-[width] duration-500"
                  style={{ width: `${progress ? Math.max(4, (progress.done / progress.total) * 100) : 4}%` }}
                />
              </div>
            </div>
          )}
    </Workspace>
  );
}
