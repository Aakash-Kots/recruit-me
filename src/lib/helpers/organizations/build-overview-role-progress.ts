import { ASSESSMENT_LIVE_STATUSES } from "@/lib/constants/assessments";
import { AssessmentStatus } from "@/lib/enums/assessments";
import type {
  BuildOverviewRoleProgressInput,
  OverviewRoleProgress,
} from "@/lib/types/organizations";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// An attempt whose role assessment is missing from the map is skipped rather
// than guessed at, so a count never lands on the wrong role.
/** Each role's submissions to review and attempts still with the candidate, keyed by role id. */
export function buildOverviewRoleProgress({
  assessments,
  roleIdByRoleAssessmentId,
}: BuildOverviewRoleProgressInput): Map<string, OverviewRoleProgress> {
  const mapped = assessments.flatMap((assessment) => {
    const roleId = roleIdByRoleAssessmentId.get(assessment.roleAssessmentId);
    return roleId === undefined ? [] : [{ roleId, assessment }];
  });
  const byRoleId = Map.groupBy(mapped, (entry) => entry.roleId);

  return new Map(
    [...byRoleId].map(([roleId, entries]) => [
      roleId,
      {
        toReviewCount: entries.filter(
          ({ assessment }) => assessment.status === AssessmentStatus.Submitted,
        ).length,
        inProgressCount: entries.filter(({ assessment }) =>
          ASSESSMENT_LIVE_STATUSES.includes(assessment.status),
        ).length,
      },
    ]),
  );
}
