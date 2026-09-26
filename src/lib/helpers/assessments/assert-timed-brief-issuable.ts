import { AssessmentFormat } from "@/lib/enums/assessments";
import { AssessmentTimedDueAtNotAllowedError } from "@/lib/errors/assessments";
import type { AssertTimedBriefIssuableInput } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A timed clock starts at Start, so a due date could only disagree with it.
/** Throw when a brief of this format can't be issued with these deadlines. */
export function assertTimedBriefIssuable({
  format,
  hasDueAt,
}: AssertTimedBriefIssuableInput): void {
  if (format !== AssessmentFormat.Timed) return;
  if (hasDueAt) throw new AssessmentTimedDueAtNotAllowedError();
}
