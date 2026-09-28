"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { signOut } from "@/lib/auth-client";
import { AppRoute } from "@/lib/enums/routes";
import { buildAuthRouteHref } from "@/lib/helpers/auth/build-auth-route-href";
import { buildOrgInvitationRoute } from "@/lib/helpers/routes/build-org-route";
import { PrimaryCtaButton } from "@/shared-components/primary-cta-button";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type InvitationSwitchAccountButtonProps = {
  invitationId: string;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Signs the wrong account out and sends the reader to sign in, returning to this invitation. */
export function InvitationSwitchAccountButton({
  invitationId,
}: InvitationSwitchAccountButtonProps) {
  const router = useRouter();
  const [isSigningOut, startSignOut] = useTransition();

  function handleSwitchAccount() {
    startSignOut(async () => {
      await signOut();
      // Without the refresh, Next can serve a cached RSC payload that still
      // renders this page for the account that just signed out.
      router.replace(
        buildAuthRouteHref({
          route: AppRoute.Login,
          callbackPath: buildOrgInvitationRoute({ invitationId }),
        }),
      );
      router.refresh();
    });
  }

  return (
    <PrimaryCtaButton
      type="button"
      className="h-9.5 w-full"
      disabled={isSigningOut}
      onClick={handleSwitchAccount}
    >
      {isSigningOut ? "Signing out…" : "Sign out and switch account"}
    </PrimaryCtaButton>
  );
}
