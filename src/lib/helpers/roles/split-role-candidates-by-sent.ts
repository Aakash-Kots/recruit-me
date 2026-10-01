import type {
  RoleCandidatesBySent,
  SplitRoleCandidatesBySentInput,
} from "@/lib/types/roles";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A candidate with no cell for the assessment, which the grid never builds but
// a stale id could ask for, counts as not sent. Each half keeps the grid's order.
/** A role's candidates split into those sent one of its assessments and those not yet sent it. */
export function splitRoleCandidatesBySent({
  candidates,
  roleAssessmentId,
}: SplitRoleCandidatesBySentInput): RoleCandidatesBySent {
  const sent = candidates.filter((entry) =>
    entry.cells.some(
      (cell) =>
        cell.roleAssessmentId === roleAssessmentId && cell.assessment !== null,
    ),
  );

  return {
    sent,
    notSent: candidates.filter((entry) => !sent.includes(entry)),
  };
}
