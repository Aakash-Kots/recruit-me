import { AssessmentBriefStatus } from "@/lib/enums/assessments";
import type { AssessmentBriefSummary } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Issuable briefs first, then the ones still being written, then the retired.
const BRIEF_STATUS_RANK: Record<AssessmentBriefStatus, number> = {
  [AssessmentBriefStatus.Active]: 0,
  [AssessmentBriefStatus.Draft]: 1,
  [AssessmentBriefStatus.Archived]: 2,
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** A new list of briefs ordered Active, Draft, Archived, keeping the given order within each. */
export function sortBriefsByStatus<Brief extends AssessmentBriefSummary>(
  briefs: readonly Brief[],
): Brief[] {
  return [...briefs].sort(
    (left, right) =>
      BRIEF_STATUS_RANK[left.status] - BRIEF_STATUS_RANK[right.status],
  );
}
