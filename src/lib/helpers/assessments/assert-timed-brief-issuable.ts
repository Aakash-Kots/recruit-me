import { AssessmentFormat } from "@/lib/enums/assessments";
import {
  AssessmentTimedDueAtNotAllowedError,
  AssessmentTimedFormatUnavailableError,
} from "@/lib/errors/assessments";
import type { AssertTimedBriefIssuableInput } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A timed clock starts at Start, so a due date could only disagree with it. Until
// Start exists, provisioning would reach in_progress with no due date and fail.
/** Throw when a brief of this format can't be issued with these deadlines. */
export function assertTimedBriefIssuable({
  format,
  hasDueAt,
}: AssertTimedBriefIssuableInput): void {
  if (format !== AssessmentFormat.Timed) return;
  if (hasDueAt) throw new AssessmentTimedDueAtNotAllowedError();
  throw new AssessmentTimedFormatUnavailableError();
}
