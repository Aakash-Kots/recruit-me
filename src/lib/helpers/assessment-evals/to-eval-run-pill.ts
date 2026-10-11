import {
  ASSESSMENT_EVAL_CATALOG,
  ASSESSMENT_EVAL_RUN_STATUS_LABELS,
  EVAL_DISTRIBUTION_BUCKET_LABELS,
} from "@/lib/constants/assessment-evals";
import {
  AssessmentEval,
  AssessmentEvalRunStatus,
  EvalDistributionBucket,
} from "@/lib/enums/assessment-evals";
import { StatusTone } from "@/lib/enums/status";
import type { ToEvalRunPillInput } from "@/lib/types/assessment-evals";
import type { AssessmentSectionPill } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// These evals spend most of a run waiting on or reading the recording and telemetry, not judging.
const RUNNING_LABELS: Partial<Record<AssessmentEval, string>> = {
  [AssessmentEval.Steering]: "Waiting for late activity",
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Red, amber and green mean run state here, never level, so a completed run
// carries no pill unless its prompt is stale or its eval is in calibration.
/** The pill an eval tile, sheet or cohort cell shows for a run's state, or null for a current result. */
export function toEvalRunPill({
  eval: assessmentEval,
  run,
  awaitingUpstream,
}: ToEvalRunPillInput): AssessmentSectionPill | null {
  if (run === null) return { tone: StatusTone.Gray, label: "Not run" };
  switch (run.status) {
    case AssessmentEvalRunStatus.Pending:
      return {
        tone: StatusTone.Gray,
        label:
          awaitingUpstream === null
            ? ASSESSMENT_EVAL_RUN_STATUS_LABELS[run.status]
            : `Waiting for ${ASSESSMENT_EVAL_CATALOG[awaitingUpstream].label}`,
      };
    case AssessmentEvalRunStatus.Running:
      return {
        tone: StatusTone.Gray,
        label:
          RUNNING_LABELS[assessmentEval] ??
          ASSESSMENT_EVAL_RUN_STATUS_LABELS[run.status],
      };
    case AssessmentEvalRunStatus.Completed:
      if (run.isPromptStale) {
        return { tone: StatusTone.Amber, label: "Older prompt" };
      }
      return run.isInCalibration
        ? {
            tone: StatusTone.Gray,
            label:
              EVAL_DISTRIBUTION_BUCKET_LABELS[
                EvalDistributionBucket.InCalibration
              ],
          }
        : null;
    case AssessmentEvalRunStatus.CitationFailed:
      return {
        tone: StatusTone.Amber,
        label: ASSESSMENT_EVAL_RUN_STATUS_LABELS[run.status],
      };
    case AssessmentEvalRunStatus.Failed:
      return {
        tone: StatusTone.Red,
        label: ASSESSMENT_EVAL_RUN_STATUS_LABELS[run.status],
      };
    case AssessmentEvalRunStatus.Skipped:
      return {
        tone: StatusTone.Gray,
        label: ASSESSMENT_EVAL_RUN_STATUS_LABELS[run.status],
      };
    case AssessmentEvalRunStatus.NotAssessable:
      return {
        tone: StatusTone.Gray,
        label: ASSESSMENT_EVAL_RUN_STATUS_LABELS[run.status],
      };
  }
}
