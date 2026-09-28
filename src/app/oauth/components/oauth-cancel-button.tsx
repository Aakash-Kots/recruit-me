"use client";

import { XCircle } from "@phosphor-icons/react";
import { OAuthDenyButton } from "@/app/oauth/components/oauth-deny-button";
import { useOAuthRedirect } from "@/hooks/use-oauth-redirect";
import { StatusTone } from "@/lib/enums/status";
import { AlertBanner } from "@/shared-components/alert-banner";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** A lone Cancel, with its own error banner, for pages that offer no other answer. */
export function OAuthCancelButton() {
  const redirect = useOAuthRedirect();

  return (
    <div className="flex w-full flex-col gap-3">
      {redirect.errorMessage ? (
        <AlertBanner tone={StatusTone.Red} icon={XCircle}>
          {redirect.errorMessage}
        </AlertBanner>
      ) : null}
      <OAuthDenyButton
        redirect={redirect}
        label="Cancel"
        pendingLabel="Cancelling…"
      />
    </div>
  );
}
