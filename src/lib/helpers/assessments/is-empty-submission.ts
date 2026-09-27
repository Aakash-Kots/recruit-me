import type { IsEmptySubmissionInput } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Whether a submission is the platform's baseline commit, so the candidate pushed nothing. */
export function isEmptySubmission({
  submissionHeadSha,
  baselineSha,
}: IsEmptySubmissionInput): boolean {
  return (
    submissionHeadSha !== null &&
    baselineSha !== null &&
    submissionHeadSha === baselineSha
  );
}
