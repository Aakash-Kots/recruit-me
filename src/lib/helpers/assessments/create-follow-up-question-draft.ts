import { ASSESSMENT_FOLLOW_UP_DEFAULT_SUGGESTED_MINUTES } from "@/lib/constants/assessments";
import type { FollowUpQuestionDraft } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** A blank follow-up question with the default answer time, ready to be written. */
export function createFollowUpQuestionDraft(): FollowUpQuestionDraft {
  return {
    key: crypto.randomUUID(),
    prompt: "",
    suggestedMinutes: String(ASSESSMENT_FOLLOW_UP_DEFAULT_SUGGESTED_MINUTES),
  };
}
