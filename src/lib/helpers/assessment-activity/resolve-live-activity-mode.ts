import {
  AssessmentActivityStreamStatus,
  LiveActivityMode,
} from "@/lib/enums/assessment-activity";
import type { ResolveLiveActivityModeInput } from "@/lib/types/assessment-activity";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Hidden and paused win over any stream state: a page nobody sees, or one whose
// submission scene is playing, must not re-read at all.
/** Choose how the candidate page stays current: not at all, from the stream, or by polling. */
export function resolveLiveActivityMode({
  isVisible,
  isPaused,
  streamStatus,
}: ResolveLiveActivityModeInput): LiveActivityMode {
  if (!isVisible || isPaused) return LiveActivityMode.Idle;
  return streamStatus === AssessmentActivityStreamStatus.Open
    ? LiveActivityMode.Streaming
    : LiveActivityMode.Polling;
}
