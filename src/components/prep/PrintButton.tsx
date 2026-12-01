"use client";

import { Printer } from "lucide-react";
import { Button } from "@/components/ui/Button";

export function PrintButton() {
  return (
    <Button variant="secondary" onClick={() => window.print()} icon={<Printer aria-hidden className="size-4" />}>
      Print
    </Button>
  );
}
