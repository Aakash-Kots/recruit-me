import { ReviewDiffFileStatus } from "@/lib/enums/assessment-evals";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// An unrecognised status still carries a patch, so it is judged like any edit.
/** Read GitHub's per-file compare status as the enum, defaulting to changed. */
export function toReviewDiffFileStatus(value: string): ReviewDiffFileStatus {
  return (
    Object.values(ReviewDiffFileStatus).find((entry) => entry === value) ??
    ReviewDiffFileStatus.Changed
  );
}
