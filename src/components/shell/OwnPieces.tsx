"use client";

import { useChoice } from "@/lib/prefs";

/**
 * When "Your own" pieces are chosen, the style rules for the pictures found in data/themes/pieces
 * on this computer. Asked for only then, so nobody else's pages wait for it.
 */
export function OwnPieces() {
  const [pieces] = useChoice("pieces");
  if (pieces !== "custom") return null;
  // eslint-disable-next-line @next/next/no-css-tags -- written by the app for the files in a folder; it cannot be bundled
  return <link rel="stylesheet" href="/api/themes/css/pieces" />;
}
