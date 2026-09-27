import type {
  BuildRoleGridRowsInput,
  RoleGridCandidate,
} from "@/lib/types/roles";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Latest by issue time rather than by last update, so an old attempt that
// changed recently (a re-run eval, say) never stands in for a newer send.
/** Each candidate with one cell per role assessment holding their latest attempt at it. */
export function buildRoleGridRows({
  roleAssessments,
  candidates,
  evalsByAssessmentId,
}: BuildRoleGridRowsInput): RoleGridCandidate[] {
  return candidates.map((candidate) => ({
    ...candidate,
    cells: roleAssessments.map((roleAssessment) => {
      const [latest] = candidate.assessments
        .filter((entry) => entry.roleAssessmentId === roleAssessment.id)
        .toSorted(
          (left, right) =>
            right.milestones.invitedAt.getTime() - left.milestones.invitedAt.getTime(),
        );
      return {
        roleAssessmentId: roleAssessment.id,
        assessment: latest ?? null,
        evals: latest === undefined ? [] : (evalsByAssessmentId.get(latest.id) ?? []),
      };
    }),
  }));
}
