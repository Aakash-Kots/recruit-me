import type { FollowUpQuestionSnapshot } from "@/lib/schemas";
import type { PinnedFollowUp } from "@/lib/types/assessments";
import type { PinnedFollowUpSummary } from "@/lib/types/assessment-follow-ups";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The answer time a pinned follow-up's questions suggest in total, in minutes. */
export function sumFollowUpSuggestedMinutes(
  questions: FollowUpQuestionSnapshot,
): number {
  return questions.reduce(
    (total, question) => total + question.suggestedMinutes,
    0,
  );
}

/** What the candidate is told about an attempt's follow-up, or null when it has none. */
export function summarizePinnedFollowUp({
  followUpQuestions,
  followUpWindowHours,
}: PinnedFollowUp): PinnedFollowUpSummary | null {
  if (followUpQuestions === null || followUpWindowHours === null) return null;
  return {
    questionCount: followUpQuestions.length,
    totalSuggestedMinutes: sumFollowUpSuggestedMinutes(followUpQuestions),
    windowHours: followUpWindowHours,
  };
}
