import { ASSESSMENT_LIVE_STATUSES } from "@/lib/constants/assessments";
import { OVERVIEW_CALL_WINDOW_DAYS } from "@/lib/constants/organizations";
import { AssessmentStatus } from "@/lib/enums/assessments";
import { CallStatus } from "@/lib/enums/calls";
import type {
  BuildOverviewStatsInput,
  OverviewStats,
} from "@/lib/types/organizations";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const MILLISECONDS_PER_DAY = 86_400_000;

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Calls are counted over a rolling window from now rather than a calendar week,
// which would need the viewer's time zone to know where the week starts.
/** The overview's four headline numbers, each read from lists the page already loaded. */
export function buildOverviewStats({
  activeCandidateCount,
  assessments,
  calls,
  now,
}: BuildOverviewStatsInput): OverviewStats {
  const windowEnd = now.getTime() + OVERVIEW_CALL_WINDOW_DAYS * MILLISECONDS_PER_DAY;

  return {
    activeCandidateCount,
    liveAssessmentCount: assessments.filter((assessment) =>
      ASSESSMENT_LIVE_STATUSES.includes(assessment.status),
    ).length,
    awaitingReviewCount: assessments.filter(
      (assessment) => assessment.status === AssessmentStatus.Submitted,
    ).length,
    upcomingCallCount: calls.filter(({ call }) => {
      const startsAt = call.scheduledAt.getTime();
      return (
        call.status === CallStatus.Scheduled &&
        startsAt >= now.getTime() &&
        startsAt < windowEnd
      );
    }).length,
  };
}
