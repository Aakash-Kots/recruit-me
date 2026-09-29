import { AssessmentEnvironment } from "@/lib/enums/assessments";
import {
  AssessmentEval,
  AssessmentEvalRunStatus,
  AssessmentEvalSettleReason,
} from "@/lib/enums/assessment-evals";
import { AssessmentRecordingConsentVersion } from "@/lib/enums/assessment-recordings";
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
  if (
    input.eval === AssessmentEval.AiCollaboration &&
    input.environment === AssessmentEnvironment.Local
  ) {
    return {
      status: AssessmentEvalRunStatus.NotAssessable,
      reason: AssessmentEvalSettleReason.LocalEnvironment,
    };
  }
  if (input.eval === AssessmentEval.ObservedWorkflow && !input.screenRecordingRequired) {
    return {
      status: AssessmentEvalRunStatus.NotAssessable,
      reason: AssessmentEvalSettleReason.NoRecording,
    };
  }
  // V1 consent never told the candidate an AI model would analyse the footage.
  if (
    input.eval === AssessmentEval.ObservedWorkflow &&
    (input.recordingConsentVersion === null ||
      input.recordingConsentVersion < AssessmentRecordingConsentVersion.V2)
  ) {
    return {
      status: AssessmentEvalRunStatus.NotAssessable,
      reason: AssessmentEvalSettleReason.RecordingConsentPredatesAnalysis,
    };
  }
  return { status: AssessmentEvalRunStatus.Pending };
}
