"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { XCircle } from "@phosphor-icons/react";
import {
  acceptWorkspaceInvitation,
  declineWorkspaceInvitation,
} from "@/app/org/actions";
import { AppRoute } from "@/lib/enums/routes";
import { StatusTone } from "@/lib/enums/status";
import { buildOrgRoute } from "@/lib/helpers/routes/build-org-route";
import { Button } from "@/shadcn-components/button";
import { AlertBanner } from "@/shared-components/alert-banner";
import { PrimaryCtaButton } from "@/shared-components/primary-cta-button";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type InvitationResponseFormProps = {
  invitationId: string;
  organizationSlug: string;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Accept or decline an invitation addressed to the viewer. */
export function InvitationResponseForm({
  invitationId,
  organizationSlug,
}: InvitationResponseFormProps) {
  const router = useRouter();
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isPending, setIsPending] = useState(false);

  async function handleAccept() {
    setIsPending(true);
    setErrorMessage(null);

    const result = await acceptWorkspaceInvitation({ invitationId });
    if (!result.ok) {
      setIsPending(false);
      setErrorMessage(result.error.message);
      return;
    }

    router.push(buildOrgRoute({ slug: organizationSlug }));
    router.refresh();
  }

  async function handleDecline() {
    setIsPending(true);
    setErrorMessage(null);

    const result = await declineWorkspaceInvitation({ invitationId });
    if (!result.ok) {
      setIsPending(false);
      setErrorMessage(result.error.message);
      return;
    }

    router.push(AppRoute.Dashboard);
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-4">
      {errorMessage ? (
        <AlertBanner tone={StatusTone.Red} icon={XCircle}>
          {errorMessage}
        </AlertBanner>
      ) : null}
      <div className="flex items-center gap-2">
        <PrimaryCtaButton
          type="button"
          className="h-9.5 flex-1"
          disabled={isPending}
          onClick={handleAccept}
        >
          Accept
        </PrimaryCtaButton>
        <Button
          type="button"
          variant="ghost"
          className="h-9.5"
          disabled={isPending}
          onClick={handleDecline}
        >
          Decline
        </Button>
      </div>
    </div>
  );
}
