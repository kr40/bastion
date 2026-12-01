"use client";

import { ExternalLink } from "lucide-react";
import { SecretKeyPanel } from "./SecretKeyPanel";

/**
 * The keys of your own Twitch application, for Chess TV on the Watch pages. You paste them yourself;
 * they are checked with Twitch, kept on this computer, left out of backups and never shown again.
 */
export function TwitchPanel() {
  return (
    <SecretKeyPanel
      endpoint="/api/settings/twitch"
      fields={[
        { key: "clientId", label: "Client ID", type: "text" },
        { key: "secret", label: "Client secret", type: "password" },
      ]}
      savedText="Keys saved. Chess TV is on the Watch pages."
      saveLabel="Save the keys"
      busyLabel="Checking with Twitch…"
      removeLabel="Remove the keys"
      errorFallback="Couldn't save the keys."
      buttonVariant="primary"
      instructions={
        <ol className="flex list-decimal flex-col gap-1 pl-5 text-small text-ink-soft">
          <li>
            <a
              href="https://dev.twitch.tv/console/apps/create"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-semibold text-brass-text underline-offset-2 hover:underline"
            >
              Register an application on Twitch
              <ExternalLink aria-hidden className="size-3.5" />
            </a>{" "}
            (free; sign in if asked). Any name that is not taken; redirect URL <span className="font-semibold text-ink">http://localhost:3000</span>; category Website Integration; client type{" "}
            <span className="font-semibold text-ink">Confidential</span>.
          </li>
          <li>Open the application with Manage, copy the Client ID, press New Secret and copy that too.</li>
          <li>Paste both here.</li>
        </ol>
      }
    />
  );
}
