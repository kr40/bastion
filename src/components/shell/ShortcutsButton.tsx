"use client";

import { Keyboard } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { OPEN_SHORTCUTS } from "./events";

/** Opens the keyboard shortcut sheet. */
export function ShortcutsButton() {
  return (
    <Button variant="secondary" onClick={() => window.dispatchEvent(new Event(OPEN_SHORTCUTS))} icon={<Keyboard aria-hidden className="size-4" />}>
      Keyboard shortcuts
    </Button>
  );
}
