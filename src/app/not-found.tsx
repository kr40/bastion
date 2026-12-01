import type { Metadata } from "next";
import { ButtonLink } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";

export const metadata: Metadata = { title: "Page not found" };

/** A link that leads nowhere: a game that was deleted, a lesson that was renamed, or a mistyped address. */
export default function NotFound() {
  return (
    <div className="page page-read">
      <PageHeader title="Page not found" />
      <div className="mt-6">
        <EmptyState
          title="There's nothing at this address"
          body="The link may be old, or the game or lesson it pointed to isn't in the app any more."
          action={
            <div className="flex flex-wrap gap-2">
              <ButtonLink href="/" variant="primary">
                Go to Today
              </ButtonLink>
              <ButtonLink href="/games" variant="secondary">
                My Games
              </ButtonLink>
              <ButtonLink href="/learn" variant="secondary">
                Learn
              </ButtonLink>
            </div>
          }
        />
      </div>
    </div>
  );
}
