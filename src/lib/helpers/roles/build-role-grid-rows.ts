import type {
  BuildRoleGridRowsInput,
  RoleGridCandidate,
} from "@/lib/types/roles";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Latest by issue time rather than by last update, so an old assessment that
// changed recently (a re-run eval, say) never stands in for a newer send.
/** Each candidate with one cell per brief column holding their latest assessment of that brief. */
export function buildRoleGridRows({
  briefs,
  candidates,
  evalsByAssessmentId,
}: BuildRoleGridRowsInput): RoleGridCandidate[] {
  return candidates.map((candidate) => ({
    ...candidate,
    cells: briefs.map(({ brief }) => {
      const [latest] = candidate.assessments
        .filter((entry) => entry.briefId === brief.id)
        .toSorted(
          (left, right) =>
            right.milestones.invitedAt.getTime() - left.milestones.invitedAt.getTime(),
        );
      return {
        briefId: brief.id,
        assessment: latest ?? null,
        evals: latest === undefined ? [] : (evalsByAssessmentId.get(latest.id) ?? []),
      };
    }),
  }));
}
