"use client";

import { CaretDown, DotsThree } from "@phosphor-icons/react";
import {
  LEAD_STATUS_LABELS,
  LEAD_TERMINAL_STATUSES,
} from "@/lib/constants/leads";
import { LeadDecisionMenuTriggerKind, LeadStatus } from "@/lib/enums/leads";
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

type LeadDecisionMenuTrigger =
  | { kind: LeadDecisionMenuTriggerKind.Icon }
  | { kind: LeadDecisionMenuTriggerKind.Labelled; label: string };

type LeadDecisionMenuProps = {
  trigger: LeadDecisionMenuTrigger;
  status: LeadStatus;
  isBusy: boolean;
  onSetStatus: (status: LeadStatus) => void;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Records the decision that ends a lead's run through its role, or reopens a decided one. */
export function LeadDecisionMenu({
  trigger,
  status,
  isBusy,
  onSetStatus,
}: LeadDecisionMenuProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        {trigger.kind === LeadDecisionMenuTriggerKind.Icon ? (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            disabled={isBusy}
            aria-label="Decide on this lead"
            className="size-7 cursor-pointer"
          >
            <DotsThree aria-hidden weight="bold" />
          </Button>
        ) : (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isBusy}
            className="cursor-pointer"
          >
            {trigger.label}
            <CaretDown aria-hidden />
          </Button>
        )}
      </DropdownMenuTrigger>

      <DropdownMenuContent align="end">
        {/* A decided lead offers the way back rather than a second decision. */}
        {status === LeadStatus.Active ? (
          LEAD_TERMINAL_STATUSES.map((terminal) => (
            <DropdownMenuItem
              key={terminal}
              className="cursor-pointer"
              onSelect={() => onSetStatus(terminal)}
            >
              Mark {LEAD_STATUS_LABELS[terminal].toLowerCase()}
            </DropdownMenuItem>
          ))
        ) : (
          <DropdownMenuItem
            className="cursor-pointer"
            onSelect={() => onSetStatus(LeadStatus.Active)}
          >
            Reopen
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
