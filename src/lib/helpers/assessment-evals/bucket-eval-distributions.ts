import {
  ASSESSMENT_EVAL_CATALOG,
  EVAL_DISTRIBUTION_LEVEL_BUCKETS,
} from "@/lib/constants/assessment-evals";
import {
  AssessmentEval,
  EvalDistributionBucket,
} from "@/lib/enums/assessment-evals";
import { toEvalDistributionBucket } from "@/lib/helpers/assessment-evals/to-eval-distribution-bucket";
import type {
  BriefEvalDistribution,
  BriefEvalDistributions,
  BucketEvalDistributionsInput,
} from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Each eval folds on its own and nothing sums across evals. "Not run" is visible
// minus runs and "Off" is collected minus visible, so an eval off everywhere gets no panel.
/** A cohort's grouped run counts folded into one level distribution per visible eval, in catalog order. */
export function bucketEvalDistributions({
  collectedCount,
  visibleCounts,
  runCounts,
}: BucketEvalDistributionsInput): BriefEvalDistributions {
  const panels = Object.values(AssessmentEval).flatMap(
    (assessmentEval): BriefEvalDistribution[] => {
      const visibleCount = visibleCounts.get(assessmentEval) ?? 0;
      if (visibleCount === 0) return [];

      const bucketedRuns = runCounts
        .filter((runCount) => runCount.eval === assessmentEval)
        .map((runCount) => ({
          bucket: toEvalDistributionBucket(runCount),
          count: runCount.count,
        }));
      const runTotal = bucketedRuns.reduce((total, run) => total + run.count, 0);
      const counts = Object.fromEntries(
        Object.values(EvalDistributionBucket).map((bucket) => [
          bucket,
          bucket === EvalDistributionBucket.NotRun
            ? Math.max(0, visibleCount - runTotal)
            : bucketedRuns
                .filter((run) => run.bucket === bucket)
                .reduce((total, run) => total + run.count, 0),
        ]),
      ) as Record<EvalDistributionBucket, number>;

      return [
        {
          eval: assessmentEval,
          label: ASSESSMENT_EVAL_CATALOG[assessmentEval].label,
          counts,
          offCount: Math.max(0, collectedCount - visibleCount),
        },
      ];
    },
  );

  return {
    collectedCount,
    panels,
    levelCountMax: Math.max(
      0,
      ...panels.flatMap((panel) =>
        EVAL_DISTRIBUTION_LEVEL_BUCKETS.map((bucket) => panel.counts[bucket]),
      ),
    ),
  };
}
