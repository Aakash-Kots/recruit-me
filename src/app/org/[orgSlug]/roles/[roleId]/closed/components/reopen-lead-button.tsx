"use client";

import { ArrowCounterClockwise } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { setWorkspaceLeadStatus } from "@/app/org/[orgSlug]/actions";
import { WORKSPACE_ACTION_NETWORK_ERROR_MESSAGE } from "@/lib/constants/organizations";
import { LeadStatus } from "@/lib/enums/leads";
import { Button } from "@/shadcn-components/button";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ReopenLeadButtonProps = {
  organizationId: string;
  leadId: string;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Hidden on click rather than redrawn: the row belongs to the board again, and
// the refresh below is what takes it off this list for good. A failure brings
// the button back with the reason beside it.
/** Puts a closed lead back onto the board, where it stands now. */
export function ReopenLeadButton({
  organizationId,
  leadId,
}: ReopenLeadButtonProps) {
  const router = useRouter();
  const [isPending, setIsPending] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleReopen() {
    setIsPending(true);
    setErrorMessage(null);

    try {
      const result = await setWorkspaceLeadStatus({
        organizationId,
        leadId,
        status: LeadStatus.Active,
      });
      if (!result.ok) {
        setErrorMessage(result.error.message);
        setIsPending(false);
        return;
      }
      router.refresh();
    } catch {
      setErrorMessage(WORKSPACE_ACTION_NETWORK_ERROR_MESSAGE);
      setIsPending(false);
    }
  }

  if (isPending) return null;

  return (
    <div className="flex shrink-0 items-center gap-2">
      {errorMessage === null ? null : (
        <span
          role="alert"
          className="text-status-red max-w-56 text-right text-xs"
        >
          Could not reopen: {errorMessage}
        </span>
      )}
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="cursor-pointer"
        onClick={handleReopen}
      >
        <ArrowCounterClockwise aria-hidden />
        Reopen
      </Button>
    </div>
  );
}
