import type { AssessmentSummary } from "@/lib/types/assessments";
import type { PickSelectedAssessmentInput } from "@/lib/types/candidates";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A stale or foreign id falls back to the first rather than 404ing, so a shared
// link to a since-cancelled one still opens the person.
/** The assessment a candidate's page opens on: the requested one if it is theirs, else the first. */
export function pickSelectedAssessment({
  assessments,
  requestedAssessmentId,
}: PickSelectedAssessmentInput): AssessmentSummary | null {
  const requested = assessments.find(
    (assessment) => assessment.id === requestedAssessmentId,
  );
  return requested ?? assessments[0] ?? null;
}
