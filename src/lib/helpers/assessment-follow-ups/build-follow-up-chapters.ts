import { max } from "date-fns";
import { FollowUpQuestionState } from "@/lib/enums/assessment-follow-ups";
import type {
  BuildFollowUpChaptersInput,
  FollowUpChapter,
} from "@/lib/types/assessment-follow-ups";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Expiry leaves the question being answered with no end stamped, so an open
// marker runs to `closedAt`; the company sees every prompt, reached or not.
/** A follow-up's questions in the order they are asked, each timed if the candidate reached it. */
export function buildFollowUpChapters({
  questions,
  markers,
  closedAt,
}: BuildFollowUpChaptersInput): FollowUpChapter[] {
  const markersByQuestionId = new Map(
    markers.map((marker) => [marker.questionId, marker]),
  );

  return questions.map((question, index): FollowUpChapter => {
    const marker = markersByQuestionId.get(question.id);
    const shared = {
      questionId: question.id,
      position: index + 1,
      prompt: question.prompt,
      suggestedMinutes: question.suggestedMinutes,
    };
    if (marker === undefined) {
      return { ...shared, state: FollowUpQuestionState.Upcoming };
    }

    const endedAt = marker.endedAt ?? max([marker.startedAt, closedAt]);
    return {
      ...shared,
      state: FollowUpQuestionState.Reached,
      startedAt: marker.startedAt,
      endedAt,
      durationMs: endedAt.getTime() - marker.startedAt.getTime(),
    };
  });
}
