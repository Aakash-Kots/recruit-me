"use client";

import { WarningCircle } from "@phosphor-icons/react";
import { ScenarioSection } from "@/app/org/[orgSlug]/roles/[roleId]/assessments/[roleAssessmentId]/components/scenario-section";
import {
  SIMULATION_CALL_MAX_MINUTES,
  SIMULATION_CALL_MIN_MINUTES,
  SIMULATION_MIN_READING_MINUTES,
} from "@/lib/constants/simulations";
import { Slider } from "@/shadcn-components/slider";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SimulationCallLengthSectionProps = {
  maxCallMinutes: number;
  /** The assessment's time limit, which the call shares with reading the case notes. */
  timeLimitMinutes: number;
  onChange: (maxCallMinutes: number) => void;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The slider keeps its full range so a shorter time limit set later shows as a
// warning here rather than silently clamping the call.
/** How long the call may run, against the time left for reading. */
export function SimulationCallLengthSection({
  maxCallMinutes,
  timeLimitMinutes,
  onChange,
}: SimulationCallLengthSectionProps) {
  const readingMinutes = timeLimitMinutes - maxCallMinutes;
  const isTooLong = readingMinutes < SIMULATION_MIN_READING_MINUTES;

  return (
    <ScenarioSection
      title="Call length"
      description="The call ends on its own at this length. The rest of the time limit is for reading the case notes."
    >
      <div className="flex flex-col gap-3">
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-sm font-medium tabular-nums">
            Up to {maxCallMinutes} min
          </span>
          <span className="text-muted-foreground text-xs tabular-nums">
            {Math.max(readingMinutes, 0)} of {timeLimitMinutes} min left to read
          </span>
        </div>
        <Slider
          aria-label="Call length in minutes"
          min={SIMULATION_CALL_MIN_MINUTES}
          max={SIMULATION_CALL_MAX_MINUTES}
          step={1}
          value={[maxCallMinutes]}
          className="cursor-pointer"
          onValueChange={([next]) => {
            if (next !== undefined) onChange(next);
          }}
        />
        {isTooLong ? (
          <p className="text-destructive flex items-center gap-1.5 text-xs">
            <WarningCircle aria-hidden className="size-3.5 shrink-0" />
            Leave at least {SIMULATION_MIN_READING_MINUTES} minutes of the time
            limit for reading before the call.
          </p>
        ) : null}
      </div>
    </ScenarioSection>
  );
}
