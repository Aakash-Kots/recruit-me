"use client";

import { createContext, useContext } from "react";
import type { SegmentedRecorder } from "@/lib/types/assessment-recordings";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Null outside a recording attempt, so a screen can tell "nothing to record"
// apart from "not recording yet".
/** The work-session recorder of the assessment page, provided above its status screens. */
export const AssessmentRecordingSessionContext =
  createContext<SegmentedRecorder | null>(null);

// /////////////////////////////////////////////
/* Hook */
// /////////////////////////////////////////////

/** The assessment page's work-session recorder, or null when the attempt does not record. */
export function useAssessmentRecordingSession(): SegmentedRecorder | null {
  return useContext(AssessmentRecordingSessionContext);
}
