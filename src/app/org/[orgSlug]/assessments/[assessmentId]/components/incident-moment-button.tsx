"use client";

import { Play } from "@phosphor-icons/react";
import { useAssessmentDetailUrlState } from "@/hooks/use-assessment-detail-url-state";
import type { TourTarget } from "@/lib/enums/onboarding";
import { formatTimeOfDay } from "@/lib/helpers/common/format-time-of-day";
import { Button } from "@/shadcn-components/button";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type IncidentMomentButtonProps = {
  at: Date;
  displayTimeZone: string;
  /** Set on the one button a guided tour spotlights. */
  tourTarget: TourTarget | null;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Sits above its card's stretched select button, so a click watches instead of selecting.
/** Opens the recording at one moment of an incident, labelled with its time. */
export function IncidentMomentButton({
  at,
  displayTimeZone,
  tourTarget,
}: IncidentMomentButtonProps) {
  const { showRecordingAt } = useAssessmentDetailUrlState();
  const time = formatTimeOfDay({ value: at, timeZone: displayTimeZone });

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      data-tour={tourTarget ?? undefined}
      aria-label={`Watch at ${time}`}
      onClick={() => showRecordingAt(at)}
      className="relative z-10 h-7 cursor-pointer gap-1.5 px-2.5 text-xs"
    >
      <Play aria-hidden weight="fill" className="size-3" />
      Watch {time}
    </Button>
  );
}
