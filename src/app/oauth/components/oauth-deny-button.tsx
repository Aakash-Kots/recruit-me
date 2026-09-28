"use client";

import { authClient } from "@/lib/auth-client";
import { OAuthDecision } from "@/lib/enums/workspace-mcp";
import type { OAuthRedirectState } from "@/lib/types/workspace-mcp";
import { Button } from "@/shadcn-components/button";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type OAuthDenyButtonProps = {
  /** The page's shared answer state, so Deny and the page's other answer lock each other out. */
  redirect: OAuthRedirectState;
  label: string;
  pendingLabel: string;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// A denial, so the connecting app hears access_denied instead of waiting on a
// browser tab that will never answer.
/** Refuse the connection and send the refusal back to the connecting app. */
export function OAuthDenyButton({
  redirect,
  label,
  pendingLabel,
}: OAuthDenyButtonProps) {
  return (
    <Button
      type="button"
      variant="outline"
      className="w-full cursor-pointer"
      disabled={redirect.pendingDecision !== null}
      onClick={() =>
        redirect.followOAuthRedirect({
          decision: OAuthDecision.Deny,
          request: () => authClient.oauth2.consent({ accept: false }),
        })
      }
    >
      {redirect.pendingDecision === OAuthDecision.Deny ? pendingLabel : label}
    </Button>
  );
}
