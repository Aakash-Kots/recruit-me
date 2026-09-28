"use client";

import { Archive, ArrowCounterClockwise, DotsThree } from "@phosphor-icons/react";
import { RoleAssessmentStatus } from "@/lib/enums/assessments";
import { GlassIconButtonVariant } from "@/lib/enums/glass-icon-button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/shadcn-components/dropdown-menu";
import { GlassIconButton } from "@/shared-components/glass-icon-button";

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
        <GlassIconButton
          variant={GlassIconButtonVariant.Secondary}
          label="More assessment actions"
        >
          <DotsThree aria-hidden weight="bold" />
        </GlassIconButton>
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
