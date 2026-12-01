"use client";

import { ArrowDown, ArrowUp, Star, Trash2 } from "lucide-react";
import { MENU, PINNABLE_MENU_ITEMS, pinnableByHref } from "@/components/shell/nav";
import { Button } from "@/components/ui/Button";
import { RowTag } from "@/components/ui/LessonList";
import { Switch } from "@/components/ui/Switch";
import { FIELD_LABEL } from "@/components/ui/Text";
import { clearMenuFavorites, moveMenuFavorite, toggleMenuFavorite, useMenuFavorites } from "@/lib/favorites";
import { useExperience, usePref } from "@/lib/prefs";

/** Settings panel for enabling, choosing, and ordering pinned Favorites in the left menu. */
export function MenuFavoritesPanel() {
  const [enabled, setEnabled] = usePref("menuFavorites");
  const { isAdvanced } = useExperience();
  const favorites = useMenuFavorites();
  const pinnedSet = new Set(favorites);
  const pinnedItems = favorites.map((h) => pinnableByHref(h)).filter((x): x is NonNullable<typeof x> => Boolean(x));

  return (
    <div className="flex flex-col gap-5">
      <div className="border-y border-line">
        <Switch
          checked={enabled}
          onChange={setEnabled}
          label="Show Favorites dropdown in the left menu"
          hint="Hover any item in the left menu and click its star to pin it to the top, or pick favorites below"
        />
      </div>

      {enabled && (
        <>
          <div>
            <div className="flex items-center justify-between gap-2">
              <p className={FIELD_LABEL}>Pinned at the top ({pinnedItems.length})</p>
              {pinnedItems.length > 0 && (
                <Button variant="quiet" icon={<Trash2 aria-hidden className="size-3.5" />} onClick={clearMenuFavorites}>
                  Clear all
                </Button>
              )}
            </div>
            {pinnedItems.length === 0 ? (
              <p className="mt-2 text-small text-ink-soft">No favorites pinned yet. Pick items below or click the star on any item in the left menu.</p>
            ) : (
              <ul className="mt-2 divide-y divide-line overflow-hidden rounded-panel border border-line bg-surface">
                {pinnedItems.map((item, idx) => (
                  <li key={item.href} className="flex items-center gap-3 px-4 py-2 text-small">
                    <Star aria-hidden className="size-4 shrink-0 fill-current text-brass-text" />
                    <span className="min-w-0 flex-1 truncate font-medium text-ink">
                      {item.label}
                      <span className="ml-2 text-caption font-normal text-ink-soft">{item.groupLabel}</span>
                    </span>
                    <span className="flex shrink-0 items-center gap-0.5">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveMenuFavorite(item.href, -1)}
                        aria-label={`Move ${item.label} up`}
                        title="Move up"
                        className="grid size-7 place-items-center rounded-control text-ink-soft hover:bg-surface-sunk hover:text-ink disabled:opacity-30"
                      >
                        <ArrowUp aria-hidden className="size-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === pinnedItems.length - 1}
                        onClick={() => moveMenuFavorite(item.href, 1)}
                        aria-label={`Move ${item.label} down`}
                        title="Move down"
                        className="grid size-7 place-items-center rounded-control text-ink-soft hover:bg-surface-sunk hover:text-ink disabled:opacity-30"
                      >
                        <ArrowDown aria-hidden className="size-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleMenuFavorite(item.href)}
                        aria-label={`Remove ${item.label} from Favorites`}
                        title="Remove"
                        className="ml-1 rounded-control px-2 py-1 text-caption font-semibold text-ink-soft hover:bg-surface-sunk hover:text-ink"
                      >
                        Unpin
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div>
            <p className={FIELD_LABEL}>Choose menu items to pin</p>
            <div className="mt-2 grid gap-4 sm:grid-cols-2">
              {MENU.map((g) => {
                const items = PINNABLE_MENU_ITEMS.filter((i) => i.groupId === g.id);
                return (
                  <div key={g.id} className="rounded-panel border border-line bg-surface p-3.5">
                    <p className="flex items-center gap-2 text-caption font-semibold text-ink-soft">
                      <g.Icon aria-hidden className="size-3.5" />
                      {g.label}
                    </p>
                    <ul className="mt-2 flex flex-col gap-1">
                      {items.map((item) => {
                        const on = pinnedSet.has(item.href);
                        return (
                          <li key={item.href}>
                            <button
                              type="button"
                              aria-pressed={on}
                              onClick={() => toggleMenuFavorite(item.href)}
                              className={`flex w-full items-center gap-2.5 rounded-control px-2.5 py-1.5 text-left text-small transition-colors ${
                                on ? "bg-brass-wash/50 font-semibold text-ink" : "text-ink-soft hover:bg-surface-sunk hover:text-ink"
                              }`}
                            >
                              <Star aria-hidden className={`size-3.5 shrink-0 ${on ? "fill-current text-brass-text" : "text-ink-faint"}`} />
                              <span className="min-w-0 flex-1 truncate">{item.label}</span>
                              {item.advancedOnly && !isAdvanced && <RowTag tone="plain">1200+</RowTag>}
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
