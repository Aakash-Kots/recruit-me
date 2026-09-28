import type { RoleAssessmentFollowUp } from "@/lib/schemas";
import type { PinnedFollowUp } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Ids are minted here, per attempt, so an answer keeps pointing at the question
// it answered however the role assessment is edited later.
/** The follow-up an attempt pins at issue, or none when it is off or asks nothing. */
export function toPinnedFollowUp(
  followUp: RoleAssessmentFollowUp,
): PinnedFollowUp {
  if (!followUp.enabled || followUp.questions.length === 0) {
    return { followUpQuestions: null, followUpWindowHours: null };
  }
  return {
    followUpQuestions: followUp.questions.map((question) => ({
      id: crypto.randomUUID(),
      prompt: question.prompt,
      suggestedMinutes: question.suggestedMinutes,
    })),
    followUpWindowHours: followUp.windowHours,
  };
}
