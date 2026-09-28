"use client";

import { CaretDown, DotsThree } from "@phosphor-icons/react";
import {
  ROLE_CANDIDATE_STATUS_LABELS,
  ROLE_CANDIDATE_TERMINAL_STATUSES,
} from "@/lib/constants/role-candidates";
import { RoleCandidateDecisionMenuTriggerKind, RoleCandidateStatus } from "@/lib/enums/role-candidates";
import { GlassIconButtonVariant } from "@/lib/enums/glass-icon-button";
import { Button } from "@/shadcn-components/button";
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

type RoleCandidateDecisionMenuTrigger =
  | { kind: RoleCandidateDecisionMenuTriggerKind.Icon }
  | { kind: RoleCandidateDecisionMenuTriggerKind.HeaderIcon }
  | { kind: RoleCandidateDecisionMenuTriggerKind.Labelled; label: string };

type RoleCandidateDecisionMenuProps = {
  trigger: RoleCandidateDecisionMenuTrigger;
  status: RoleCandidateStatus;
  onSetStatus: (status: RoleCandidateStatus) => void;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Records the decision that ends a role candidate's run through its role, or reopens a decided one. */
export function RoleCandidateDecisionMenu({
  trigger,
  status,
  onSetStatus,
}: RoleCandidateDecisionMenuProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        {trigger.kind === RoleCandidateDecisionMenuTriggerKind.HeaderIcon ? (
          <GlassIconButton
            variant={GlassIconButtonVariant.Secondary}
            label="Decide on this candidate"
          >
            <DotsThree aria-hidden weight="bold" />
          </GlassIconButton>
        ) : trigger.kind === RoleCandidateDecisionMenuTriggerKind.Icon ? (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Decide on this candidate"
            className="size-7 cursor-pointer"
          >
            <DotsThree aria-hidden weight="bold" />
          </Button>
        ) : (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="cursor-pointer"
          >
            {trigger.label}
            <CaretDown aria-hidden />
          </Button>
        )}
      </DropdownMenuTrigger>

      <DropdownMenuContent align="end">
        {/* A decided role candidate offers the way back rather than a second decision. */}
        {status === RoleCandidateStatus.Active ? (
          ROLE_CANDIDATE_TERMINAL_STATUSES.map((terminal) => (
            <DropdownMenuItem
              key={terminal}
              className="cursor-pointer"
              onSelect={() => onSetStatus(terminal)}
            >
              Mark {ROLE_CANDIDATE_STATUS_LABELS[terminal].toLowerCase()}
            </DropdownMenuItem>
          ))
        ) : (
          <DropdownMenuItem
            className="cursor-pointer"
            onSelect={() => onSetStatus(RoleCandidateStatus.Active)}
          >
            Reopen
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
