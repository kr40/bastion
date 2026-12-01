"use client"; // Error boundaries must be Client Components

import { useEffect } from "react";
import { Button, ButtonLink } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";

/** Shown when a page fails to load. Your data isn't affected; trying again is usually enough. */
export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="page page-read">
      <PageHeader title="This page didn't load" />
      <div className="mt-6">
        <EmptyState
          title="Something went wrong on this page"
          body="Nothing you've saved is affected. Try again; if it keeps happening, check that the app's server is still running."
          action={
            <div className="flex flex-wrap gap-2">
              <Button variant="primary" onClick={() => retry()}>
                Try again
              </Button>
              <ButtonLink href="/" variant="secondary">
                Go to Today
              </ButtonLink>
            </div>
          }
        />
      </div>
    </div>
  );
}
