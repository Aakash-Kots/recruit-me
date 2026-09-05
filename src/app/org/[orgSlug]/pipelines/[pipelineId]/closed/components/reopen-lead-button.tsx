"use client";

import { ArrowCounterClockwise } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { setWorkspaceLeadStatus } from "@/app/org/[orgSlug]/actions";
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

// Hidden on success rather than redrawn: the row belongs to the board again,
// and the refresh below is what takes it off this list for good.
/** Puts a closed lead back onto the board, where it stands now. */
export function ReopenLeadButton({
  organizationId,
  leadId,
}: ReopenLeadButtonProps) {
  const router = useRouter();
  const [isBusy, setIsBusy] = useState(false);
  const [isReopened, setIsReopened] = useState(false);

  async function handleReopen() {
    setIsBusy(true);
    setIsReopened(true);

    const result = await setWorkspaceLeadStatus({
      organizationId,
      leadId,
      status: LeadStatus.Active,
    });
    setIsBusy(false);
    if (!result.ok) {
      setIsReopened(false);
      return;
    }
    router.refresh();
  }

  if (isReopened) return null;

  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      disabled={isBusy}
      className="cursor-pointer"
      onClick={handleReopen}
    >
      <ArrowCounterClockwise aria-hidden />
      Reopen
    </Button>
  );
}
