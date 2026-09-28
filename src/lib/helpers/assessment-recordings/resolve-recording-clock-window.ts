import { min } from "date-fns";
import type {
  RecordingSpan,
  ResolveRecordingClockWindowInput,
} from "@/lib/types/assessment-recordings";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// The clock runs from the start to the submission, or to now while the work is
// still live, so time not yet elapsed never reads as a gap.
/** The stretch of the assessment clock a recording's coverage is measured against. */
export function resolveRecordingClockWindow({
  startedAt,
  submittedAt,
  dueAt,
  now,
}: ResolveRecordingClockWindowInput): RecordingSpan {
  return {
    startedAt: startedAt ?? now,
    endedAt: submittedAt ?? min([dueAt ?? now, now]),
  };
}
