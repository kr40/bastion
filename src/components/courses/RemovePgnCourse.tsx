"use client";

import { Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/Button";

/** Removes a course that was made from a PGN. It asks once more first; your PGN file itself isn't touched. */
export function RemovePgnCourse({ id }: { id: string }) {
  const router = useRouter();
  const [sure, setSure] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const remove = async () => {
    const res = await fetch("/api/courses", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "remove", id }) });
    if (!res.ok) return setError(((await res.json()) as { error?: string }).error ?? "That didn't work.");
    router.push("/learn/my-courses");
    router.refresh();
  };
  if (!sure) {
    return (
      <Button variant="quiet" onClick={() => setSure(true)} icon={<Trash2 aria-hidden className="size-4" />}>
        Remove this course
      </Button>
    );
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-2 text-small">
      <span className="text-ink-soft">Remove it from the app? Your PGN file isn&apos;t touched.</span>
      <Button variant="secondary" className="h-8" onClick={() => void remove()}>
        Yes, remove it
      </Button>
      <Button variant="quiet" className="h-8" onClick={() => setSure(false)}>
        Keep it
      </Button>
      {error && <span className="text-blunder">{error}</span>}
    </span>
  );
}
