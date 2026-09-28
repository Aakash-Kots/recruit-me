"use client";

import { XCircle } from "@phosphor-icons/react";
import { OAuthDenyButton } from "@/app/oauth/components/oauth-deny-button";
import { useOAuthRedirect } from "@/hooks/use-oauth-redirect";
import { authClient } from "@/lib/auth-client";
import { StatusTone } from "@/lib/enums/status";
import { OAuthDecision } from "@/lib/enums/workspace-mcp";
import { AlertBanner } from "@/shared-components/alert-banner";
import { PrimaryCtaButton } from "@/shared-components/primary-cta-button";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Approve or deny the connection; either answer returns the visitor to the connecting app. */
export function OAuthConsentForm() {
  const redirect = useOAuthRedirect();
  const { pendingDecision, errorMessage, followOAuthRedirect } = redirect;
  const isAnswering = pendingDecision !== null;

  return (
    <div className="flex w-full flex-col gap-4">
      {errorMessage ? (
        <AlertBanner tone={StatusTone.Red} icon={XCircle}>
          {errorMessage}
        </AlertBanner>
      ) : null}
      <div className="flex flex-col gap-2">
        <PrimaryCtaButton
          type="button"
          className="h-9.5 w-full"
          disabled={isAnswering}
          onClick={() =>
            followOAuthRedirect({
              decision: OAuthDecision.Allow,
              request: () => authClient.oauth2.consent({ accept: true }),
            })
          }
        >
          {pendingDecision === OAuthDecision.Allow ? "Allowing…" : "Allow"}
        </PrimaryCtaButton>
        <OAuthDenyButton
          redirect={redirect}
          label="Deny"
          pendingLabel="Denying…"
        />
      </div>
    </div>
  );
}
