"use client";

import { DotsThree } from "@phosphor-icons/react";
import {
  LEAD_STATUS_LABELS,
  LEAD_TERMINAL_STATUSES,
} from "@/lib/constants/leads";
import { LeadStatus } from "@/lib/enums/leads";
import type { PipelineStageSummary } from "@/lib/types/pipelines";
import { Button } from "@/shadcn-components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/shadcn-components/dropdown-menu";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type MoveLeadMenuProps = {
  currentStageId: string;
  stages: PipelineStageSummary[];
  status: LeadStatus;
  isBusy: boolean;
  onMove: (toStageId: string) => void;
  onSetStatus: (status: LeadStatus) => void;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// A menu rather than drag-and-drop: a board that only works with a mouse and a
// steady hand is a board half the team cannot use.
/** Moves a lead between stages and records the outcome that ends its run. */
export function MoveLeadMenu({
  currentStageId,
  stages,
  status,
  isBusy,
  onMove,
  onSetStatus,
}: MoveLeadMenuProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          disabled={isBusy}
          aria-label="Move or close this lead"
          className="size-7 cursor-pointer"
        >
          <DotsThree aria-hidden weight="bold" />
        </Button>
      </DropdownMenuTrigger>

      <DropdownMenuContent align="end">
        <DropdownMenuLabel>Move to</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={currentStageId} onValueChange={onMove}>
          {stages.map((stage) => (
            <DropdownMenuRadioItem
              key={stage.id}
              value={stage.id}
              className="cursor-pointer"
            >
              {stage.name}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>

        <DropdownMenuSeparator />

        {/* An outcome is a status rather than a column, so a closed lead offers
            the way back rather than a second set of outcomes. */}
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
