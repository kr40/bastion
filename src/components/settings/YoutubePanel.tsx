"use client";

import { ExternalLink } from "lucide-react";
import { SecretKeyPanel } from "./SecretKeyPanel";

/**
 * Your YouTube API key, for the Videos page under Watch. You paste it yourself; it is checked with
 * one small request, kept on this computer, left out of backups and never shown again.
 */
export function YoutubePanel() {
  return (
    <SecretKeyPanel
      endpoint="/api/settings/youtube"
      fields={[{ key: "key", label: "API key", type: "password" }]}
      savedText="Key saved. Channels and series are on the Videos page under Watch."
      saveLabel="Save the key"
      busyLabel="Checking with YouTube…"
      removeLabel="Remove the key"
      errorFallback="Couldn't save the key."
      buttonVariant="primary"
      instructions={
        <p className="text-small text-ink-soft">
          A key for the{" "}
          <a
            href="https://console.cloud.google.com/apis/library/youtube.googleapis.com"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 font-semibold text-brass-text underline-offset-2 hover:underline"
          >
            YouTube Data API v3
            <ExternalLink aria-hidden className="size-3.5" />
          </a>{" "}
          from a Google Cloud project of your own (free within its daily allowance). Paste it here.
        </p>
      }
    />
  );
}
