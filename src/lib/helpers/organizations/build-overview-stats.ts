import { ASSESSMENT_LIVE_STATUSES } from "@/lib/constants/assessments";
import { AssessmentStatus } from "@/lib/enums/assessments";
import type {
  BuildOverviewStatsInput,
  OverviewStats,
} from "@/lib/types/organizations";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** The overview's three headline numbers, each read from lists the page already loaded. */
export function buildOverviewStats({
  activeCandidateCount,
  assessments,
}: BuildOverviewStatsInput): OverviewStats {
  return {
    activeCandidateCount,
    liveAssessmentCount: assessments.filter((assessment) =>
      ASSESSMENT_LIVE_STATUSES.includes(assessment.status),
    ).length,
    awaitingReviewCount: assessments.filter(
      (assessment) => assessment.status === AssessmentStatus.Submitted,
    ).length,
  };
}
