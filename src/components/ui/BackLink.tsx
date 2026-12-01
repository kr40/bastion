"use client";

import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useSyncExternalStore } from "react";
import { pageLabel } from "@/components/shell/nav";
import { leftAt } from "@/components/ui/RememberList";
import { cameFrom, subscribeCameFrom } from "@/lib/came-from";

const BACK_CLASS = "inline-flex min-h-6 items-center gap-1 text-small text-ink-soft transition-colors hover:text-ink";

/**
 * The shared back link (GEMINI.md §6): returns to the page that linked here (via cameFrom) when one did,
 * otherwise to the screen's own parent (`href`/`label`), restoring saved list filters when `remember` is set.
 * Always carries `data-back` so TrailKeeper never mistakes clicking "back" for a forward navigation.
 */
export function BackLink({
  href,
  label,
  remember,
  onClick,
  className = "",
}: {
  href?: string;
  label: string;
  remember?: string;
  onClick?: () => void;
  className?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const origin = useSyncExternalStore(
    subscribeCameFrom,
    () => cameFrom(pathname),
    () => null,
  );
  const [originHref, originTitle] = origin?.split("\t") ?? [];
  const upHref = href?.split(/[?#]/)[0];
  const originPath = originHref?.split("?")[0];
  const resolved =
    href && originHref && originPath !== pathname
      ? { href: originHref, label: originPath === upHref ? label : (pageLabel(originPath ?? "") ?? (originTitle || "Back")), remember: undefined }
      : { href, label, remember };

  if (resolved.href) {
    return (
      <Link
        href={resolved.href}
        data-back
        className={`${BACK_CLASS} ${className}`}
        onClick={(e) => {
          if (!resolved.remember || !resolved.href) return;
          const was = leftAt(resolved.remember);
          // Only the same page with its own query string: never another address.
          if (was && was.startsWith(`${resolved.href}?`)) {
            e.preventDefault();
            router.push(was);
          }
        }}
      >
        <ChevronLeft aria-hidden className="size-4" />
        {resolved.label}
      </Link>
    );
  }
  return (
    <button type="button" data-back onClick={onClick} className={`${BACK_CLASS} ${className}`}>
      <ChevronLeft aria-hidden className="size-4" />
      {resolved.label}
    </button>
  );
}
