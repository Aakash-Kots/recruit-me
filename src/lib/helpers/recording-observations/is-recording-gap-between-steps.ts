import type { StampedRecordingGap } from "@/lib/types/assessment-recordings";
import type { StoredObservationStep } from "@/lib/types/recording-observations";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Steps never run into a gap, so a gap starting between two starts separates them.
/** Whether a recording gap starts between one step's start and the next's. */
export function isRecordingGapBetweenSteps(
  gaps: readonly StampedRecordingGap[],
  previous: StoredObservationStep,
  next: StoredObservationStep,
): boolean {
  const fromMs = Date.parse(previous.startedAt);
  const toMs = Date.parse(next.startedAt);
  return gaps.some((gap) => {
    const gapMs = Date.parse(gap.startedAt);
    return gapMs >= fromMs && gapMs < toMs;
  });
}
