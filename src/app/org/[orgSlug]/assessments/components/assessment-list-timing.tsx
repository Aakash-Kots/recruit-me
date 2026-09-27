"use client";

import { useNow } from "@/hooks/use-now";
import { describeAssessmentListTiming } from "@/lib/helpers/assessments/describe-assessment-list-timing";
import type { AssessmentSummary } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentListTimingProps = {
  assessment: AssessmentSummary;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Its own client leaf so the card stays renderable from server components;
// minute ticks are precise enough for "38 minutes left" in a list.
/** A timed list card's timing line, such as "Started 2:02 PM PDT · 38 minutes left". */
export function AssessmentListTiming({ assessment }: AssessmentListTimingProps) {
  const now = useNow();
  const timing = describeAssessmentListTiming({ assessment, now });
  if (timing === null) return null;

  return (
    <span className="text-muted-foreground truncate font-mono text-xs">
      {timing}
    </span>
  );
}
