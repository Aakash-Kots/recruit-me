"use client";

import { ArrowRight } from "@phosphor-icons/react";
import { useAssessmentDetailUrlState } from "@/hooks/use-assessment-detail-url-state";
import { ASSESSMENT_RECORDING_FOOTAGE_DELETED_NOTE } from "@/lib/constants/assessment-recordings";
import { Button } from "@/shadcn-components/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shadcn-components/tooltip";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RecordingMomentJumpButtonProps = {
  at: Date;
  /** Set once retention has deleted the footage, which leaves nothing to jump to. */
  isFootageDeleted: boolean;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// A disabled button swallows pointer events, so the span is what the tooltip hangs on.
/** Opens the Recording sheet a few seconds before a moment an eval saw on screen. */
export function RecordingMomentJumpButton({
  at,
  isFootageDeleted,
}: RecordingMomentJumpButtonProps) {
  const { showRecordingAt } = useAssessmentDetailUrlState();

  if (isFootageDeleted) {
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <span tabIndex={0} className="shrink-0">
            <Button type="button" variant="ghost" size="sm" disabled>
              Jump
              <ArrowRight aria-hidden />
            </Button>
          </span>
        </TooltipTrigger>
        <TooltipContent>{ASSESSMENT_RECORDING_FOOTAGE_DELETED_NOTE}</TooltipContent>
      </Tooltip>
    );
  }

  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      onClick={() => showRecordingAt(at)}
      className="shrink-0 cursor-pointer"
    >
      Jump
      <ArrowRight aria-hidden />
    </Button>
  );
}
