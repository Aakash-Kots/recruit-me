import type { RoleAssessmentFollowUpQuestion } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Order counts: a reorder changes what an attempt is asked, so it versions.
/** Whether two follow-up question lists ask the same questions in the same order. */
export function areFollowUpQuestionsEqual(
  current: readonly RoleAssessmentFollowUpQuestion[],
  next: readonly RoleAssessmentFollowUpQuestion[],
): boolean {
  return (
    current.length === next.length &&
    current.every(
      (question, index) =>
        question.prompt === next[index]?.prompt &&
        question.suggestedMinutes === next[index]?.suggestedMinutes,
    )
  );
}
