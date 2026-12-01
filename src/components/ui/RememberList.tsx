"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect } from "react";

const key = (name: string) => `list:${name}`;

/** Where a list was last left (its address with the filter), for this browser tab. */
export function leftAt(name: string): string | null {
  try {
    return sessionStorage.getItem(key(name));
  } catch {
    return null;
  }
}

/**
 * Put on a list page that has a filter in its address. It notes the address as you use the list, so
 * the "back" link of a page opened from it returns to the list as you left it, not to the list unfiltered.
 */
export function RememberList({ name }: { name: string }) {
  const path = usePathname();
  const q = useSearchParams().toString();
  useEffect(() => {
    try {
      sessionStorage.setItem(key(name), q ? `${path}?${q}` : path);
    } catch {}
  }, [name, path, q]);
  return null;
}
