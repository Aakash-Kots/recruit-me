"use client";

import { Archive, ArrowCounterClockwise, DotsThree } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { setWorkspaceBriefStatus } from "@/app/org/[orgSlug]/actions";
import { WORKSPACE_ACTION_NETWORK_ERROR_MESSAGE } from "@/lib/constants/organizations";
import { AssessmentBriefStatus } from "@/lib/enums/assessments";
import { Button } from "@/shadcn-components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/shadcn-components/dropdown-menu";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BriefStatusMenuProps = {
  organizationId: string;
  briefId: string;
  status: AssessmentBriefStatus;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Publishing is the header's primary button; this holds the moves away from it.
/** The ⋯ menu that moves a brief back to draft or archives it. */
export function BriefStatusMenu({ organizationId, briefId, status }: BriefStatusMenuProps) {
  const router = useRouter();
  const [isBusy, setIsBusy] = useState(false);

  async function handleSetStatus(next: AssessmentBriefStatus) {
    setIsBusy(true);
    try {
      const result = await setWorkspaceBriefStatus({ organizationId, briefId, status: next });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      router.refresh();
    } catch {
      toast.error(WORKSPACE_ACTION_NETWORK_ERROR_MESSAGE);
    } finally {
      setIsBusy(false);
    }
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="More brief actions"
          disabled={isBusy}
          className="cursor-pointer"
        >
          <DotsThree aria-hidden weight="bold" className="size-5" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {status === AssessmentBriefStatus.Draft ? null : (
          <DropdownMenuItem
            className="cursor-pointer"
            onSelect={() => void handleSetStatus(AssessmentBriefStatus.Draft)}
          >
            <ArrowCounterClockwise aria-hidden />
            {status === AssessmentBriefStatus.Archived ? "Restore as draft" : "Move to draft"}
          </DropdownMenuItem>
        )}
        {status === AssessmentBriefStatus.Archived ? null : (
          <DropdownMenuItem
            variant="destructive"
            className="cursor-pointer"
            onSelect={() => void handleSetStatus(AssessmentBriefStatus.Archived)}
          >
            <Archive aria-hidden />
            Archive
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
