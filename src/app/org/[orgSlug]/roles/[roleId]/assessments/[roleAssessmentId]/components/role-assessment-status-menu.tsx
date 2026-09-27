"use client";

import { Archive, ArrowCounterClockwise, DotsThree } from "@phosphor-icons/react";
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
  /** The status on screen, which may be one the server is still confirming. */
  status: RoleAssessmentStatus;
  onStatusChange: (status: RoleAssessmentStatus) => void;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Publishing is the header's primary button; this holds the moves away from it.
// The header owns the status, so its pill and this menu flip together.
/** The ⋯ menu that moves a role assessment back to draft, archives it, or restores it. */
export function RoleAssessmentStatusMenu({
  status,
  onStatusChange,
}: RoleAssessmentStatusMenuProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="More assessment actions"
          className="cursor-pointer"
        >
          <DotsThree aria-hidden weight="bold" className="size-5" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {status === RoleAssessmentStatus.Draft ? null : (
          <DropdownMenuItem
            className="cursor-pointer"
            onSelect={() => onStatusChange(RoleAssessmentStatus.Draft)}
          >
            <ArrowCounterClockwise aria-hidden />
            {status === RoleAssessmentStatus.Archived ? "Restore as draft" : "Move to draft"}
          </DropdownMenuItem>
        )}
        {status === RoleAssessmentStatus.Archived ? null : (
          <DropdownMenuItem
            variant="destructive"
            className="cursor-pointer"
            onSelect={() => onStatusChange(RoleAssessmentStatus.Archived)}
          >
            <Archive aria-hidden />
            Archive
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
