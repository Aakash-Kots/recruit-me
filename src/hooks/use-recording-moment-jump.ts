"use client";

import { createContext, useContext } from "react";
import { useAssessmentDetailUrlState } from "@/hooks/use-assessment-detail-url-state";
import type { RecordingMomentJump } from "@/lib/types/assessment-recordings";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** Where a Jump to a recording moment goes, when a page shows the recording somewhere other than its sheet. */
export const RecordingMomentJumpContext = createContext<RecordingMomentJump | null>(null);

// /////////////////////////////////////////////
/* Hook */
// /////////////////////////////////////////////

/** Jump to a recording moment: the enclosing page's own player if it has one, else the Recording sheet. */
export function useRecordingMomentJump(): RecordingMomentJump {
  const jumpOverride = useContext(RecordingMomentJumpContext);
  const { showRecordingAt } = useAssessmentDetailUrlState();

  return jumpOverride ?? showRecordingAt;
}
