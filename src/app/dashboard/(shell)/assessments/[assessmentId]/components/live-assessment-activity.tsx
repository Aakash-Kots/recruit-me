"use client";

import { useLiveAssessmentActivity } from "@/hooks/use-live-assessment-activity";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LiveAssessmentActivityProps = {
  assessmentId: string;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// A component rather than only the hook so server components can mount it.
/** Keeps an in-progress code attempt's page current as its activity lands; renders nothing. */
export function LiveAssessmentActivity({
  assessmentId,
}: LiveAssessmentActivityProps) {
  useLiveAssessmentActivity({ assessmentId });
  return null;
}
