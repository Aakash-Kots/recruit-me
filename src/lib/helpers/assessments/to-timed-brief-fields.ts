import { AssessmentFormat } from "@/lib/enums/assessments";
import type { BriefEditorDraft, TimedBriefFields } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Mirrors what the brief service stores: a take-home keeps no timed fields,
// however the hidden inputs were left.
/** The time limit and start window a draft would save as. */
export function toTimedBriefFields(draft: BriefEditorDraft): TimedBriefFields {
  if (draft.format !== AssessmentFormat.Timed) {
    return { timeLimitMinutes: null, startWindowHours: null };
  }
  return {
    timeLimitMinutes:
      draft.timeLimitMinutes.trim() === "" ? null : Number(draft.timeLimitMinutes),
    startWindowHours:
      draft.startWindowHours.trim() === "" ? null : Number(draft.startWindowHours),
  };
}
