import { ASSESSMENT_TERMINAL_STATUSES } from "@/lib/constants/assessments";
import type {
  AssessmentCandidateSummary,
  CandidateAssessmentGroups,
} from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Group a candidate's assessments into the live ones and the ones whose lifecycle is over. */
export function splitCandidateAssessments(
  assessments: AssessmentCandidateSummary[],
): CandidateAssessmentGroups {
  return {
    open: assessments.filter(
      (assessment) => !ASSESSMENT_TERMINAL_STATUSES.includes(assessment.status),
    ),
    closed: assessments.filter((assessment) =>
      ASSESSMENT_TERMINAL_STATUSES.includes(assessment.status),
    ),
  };
}
