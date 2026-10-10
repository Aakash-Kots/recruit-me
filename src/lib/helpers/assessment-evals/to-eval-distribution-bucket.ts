import { EVAL_DISTRIBUTION_LEVEL_BUCKETS } from "@/lib/constants/assessment-evals";
import {
  AssessmentEvalRunStatus,
  EvalDistributionBucket,
} from "@/lib/enums/assessment-evals";
import { isEvalReleased } from "@/lib/helpers/assessment-evals/is-eval-released";
import type { ToEvalDistributionBucketInput } from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Only a completed run's level counts: a level on any other status is ignored, and
// a completed run without a whole level 1–5 reads as failed, never as a low level.
// A completed run of an eval in calibration has its own bucket, whatever it stored.
/** The distribution bucket one run falls in, from its eval, status and stored level. */
export function toEvalDistributionBucket({
  eval: assessmentEval,
  status,
  level,
}: ToEvalDistributionBucketInput): EvalDistributionBucket {
  switch (status) {
    case AssessmentEvalRunStatus.Completed:
      if (!isEvalReleased(assessmentEval)) {
        return EvalDistributionBucket.InCalibration;
      }
      return (
        (level === null
          ? undefined
          : EVAL_DISTRIBUTION_LEVEL_BUCKETS[level - 1]) ??
        EvalDistributionBucket.Failed
      );
    case AssessmentEvalRunStatus.Pending:
    case AssessmentEvalRunStatus.Running:
      return EvalDistributionBucket.Queued;
    case AssessmentEvalRunStatus.CitationFailed:
      return EvalDistributionBucket.CitationsIncomplete;
    case AssessmentEvalRunStatus.Failed:
      return EvalDistributionBucket.Failed;
    case AssessmentEvalRunStatus.Skipped:
      return EvalDistributionBucket.Skipped;
    case AssessmentEvalRunStatus.NotAssessable:
      return EvalDistributionBucket.NotAssessable;
  }
}
