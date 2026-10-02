import type {
  CountUnrecordedAgentActivityInput,
  UnrecordedAgentActivity,
} from "@/lib/types/assessment-recordings";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A gap is half-open, so an instant on its end edge is the moment recording
// resumed and is counted as recorded.
/** How many prompts and agent edits fell inside a gap in the recording. */
export function countUnrecordedAgentActivity({
  gaps,
  promptTimes,
  editTimes,
}: CountUnrecordedAgentActivityInput): UnrecordedAgentActivity {
  const isInGap = (at: Date) =>
    gaps.some(
      (gap) =>
        at.getTime() >= gap.startedAt.getTime() &&
        at.getTime() < gap.endedAt.getTime(),
    );
  return {
    promptCount: promptTimes.filter(isInGap).length,
    editCount: editTimes.filter(isInGap).length,
  };
}
