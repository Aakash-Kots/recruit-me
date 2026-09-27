"use client";

import { Archive, ArrowCounterClockwise, DotsThree } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { setWorkspaceRoleAssessmentStatus } from "@/app/org/[orgSlug]/actions";
import { WORKSPACE_ACTION_NETWORK_ERROR_MESSAGE } from "@/lib/constants/organizations";
import { RoleAssessmentStatus } from "@/lib/enums/assessments";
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

type RoleAssessmentStatusMenuProps = {
  organizationId: string;
  roleAssessmentId: string;
  status: RoleAssessmentStatus;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Publishing is the header's primary button; this holds the moves away from it.
/** The ⋯ menu that moves a role assessment back to draft, archives it, or restores it. */
export function RoleAssessmentStatusMenu({
  organizationId,
  roleAssessmentId,
  status,
}: RoleAssessmentStatusMenuProps) {
  const router = useRouter();
  const [isBusy, setIsBusy] = useState(false);

  async function handleSetStatus(next: RoleAssessmentStatus) {
    setIsBusy(true);
    try {
      const result = await setWorkspaceRoleAssessmentStatus({
        organizationId,
        roleAssessmentId,
        status: next,
      });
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
          aria-label="More assessment actions"
          disabled={isBusy}
          className="cursor-pointer"
        >
          <DotsThree aria-hidden weight="bold" className="size-5" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {status === RoleAssessmentStatus.Draft ? null : (
          <DropdownMenuItem
            className="cursor-pointer"
            onSelect={() => void handleSetStatus(RoleAssessmentStatus.Draft)}
          >
            <ArrowCounterClockwise aria-hidden />
            {status === RoleAssessmentStatus.Archived ? "Restore as draft" : "Move to draft"}
          </DropdownMenuItem>
        )}
        {status === RoleAssessmentStatus.Archived ? null : (
          <DropdownMenuItem
            variant="destructive"
            className="cursor-pointer"
            onSelect={() => void handleSetStatus(RoleAssessmentStatus.Archived)}
          >
            <Archive aria-hidden />
            Archive
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
