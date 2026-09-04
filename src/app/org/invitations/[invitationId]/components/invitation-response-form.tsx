"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Warning } from "@phosphor-icons/react";
import {
  acceptWorkspaceInvitation,
  declineWorkspaceInvitation,
} from "@/app/org/actions";
import { AppRoute } from "@/lib/enums/routes";
import { buildOrgRoute } from "@/lib/helpers/routes/build-org-route";
import { Alert, AlertDescription } from "@/shadcn-components/alert";
import { Button } from "@/shadcn-components/button";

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
        <Alert variant="destructive">
          <Warning />
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      ) : null}
      <div className="flex items-center gap-2">
        <Button
          type="button"
          className="cursor-pointer"
          disabled={isPending}
          onClick={handleAccept}
        >
          Accept
        </Button>
        <Button
          type="button"
          variant="ghost"
          className="cursor-pointer"
          disabled={isPending}
          onClick={handleDecline}
        >
          Decline
        </Button>
      </div>
    </div>
  );
}
