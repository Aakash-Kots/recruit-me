import {
  AssessmentEval,
  AssessmentEvalRunStatus,
  AssessmentEvalSettleReason,
} from "@/lib/enums/assessment-evals";
import type {
  EvalEligibility,
  EvalEligibilityInput,
} from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// The rules run in order and the first match wins. Settling on the diff itself
// (nothing reviewable, compare unavailable) needs I/O, so the pipeline does it.
/** Whether a new run should be judged, or settled at creation with a reason. */
export function resolveEvalEligibility(
  input: EvalEligibilityInput,
): EvalEligibility {
  if (input.headSha === input.baselineSha) {
    return {
      status: AssessmentEvalRunStatus.Skipped,
      reason: AssessmentEvalSettleReason.EmptySubmission,
    };
  }
  if (
    (input.eval === AssessmentEval.CodeQuality ||
      input.eval === AssessmentEval.EngineeringProcess) &&
    input.baselineSha === null
  ) {
    return {
      status: AssessmentEvalRunStatus.NotAssessable,
      reason: AssessmentEvalSettleReason.NoBaseline,
    };
  }
  return { status: AssessmentEvalRunStatus.Pending };
}
