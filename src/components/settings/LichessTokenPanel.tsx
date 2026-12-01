"use client";

import { ExternalLink } from "lucide-react";
import { SecretKeyPanel } from "./SecretKeyPanel";

/**
 * Optional personal Lichess token. Used only for opening statistics at your
 * level. You paste it yourself; it's stored on this computer and never shown again.
 */
export function LichessTokenPanel() {
  return (
    <SecretKeyPanel
      endpoint="/api/settings/lichess"
      fields={[{ key: "token", label: "Lichess token", placeholder: "lip_…", mono: true }]}
      savedText="Token saved. Opening statistics for players at your level are on."
      saveLabel="Save token"
      busyLabel="Checking…"
      removeLabel="Remove token"
      errorFallback="Couldn't save the token."
      instructions={
        <ol className="flex list-decimal flex-col gap-1 pl-5 text-small text-ink-soft">
          <li>
            <a
              href="https://lichess.org/account/oauth/token/create?description=Bastion"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-semibold text-brass-text underline-offset-2 hover:underline"
            >
              Create a token on Lichess
              <ExternalLink aria-hidden className="size-3.5" />
            </a>{" "}
            (sign in if asked). Leave every permission box unticked: none are needed.
          </li>
          <li>Paste it below. It stays on the Bastion host and is only sent to Lichess.</li>
        </ol>
      }
    />
  );
}
