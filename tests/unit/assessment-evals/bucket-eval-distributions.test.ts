import { describe, expect, test } from "vitest";
import {
  AssessmentEval,
  AssessmentEvalRunStatus,
  EvalDistributionBucket,
} from "@/lib/enums/assessment-evals";
import { bucketEvalDistributions } from "@/lib/helpers/assessment-evals/bucket-eval-distributions";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("bucketEvalDistributions", () => {
  test("gives no panel to an eval that is off everywhere", () => {
    const { panels } = bucketEvalDistributions({
      collectedCount: 4,
      visibleCounts: new Map([[AssessmentEval.Code, 4]]),
      runCounts: [],
    });

    expect(panels.map((panel) => panel.eval)).toEqual([AssessmentEval.Code]);
  });

  test("keeps catalog order whatever order the counts arrive in", () => {
    const { panels } = bucketEvalDistributions({
      collectedCount: 2,
      visibleCounts: new Map([
        [AssessmentEval.Steering, 2],
        [AssessmentEval.Code, 2],
      ]),
      runCounts: [],
    });

    expect(panels.map((panel) => panel.eval)).toEqual([
      AssessmentEval.Code,
      AssessmentEval.Steering,
    ]);
  });

  test("folds status and level groups into buckets, with not run and off as remainders", () => {
    const { panels, levelCountMax } = bucketEvalDistributions({
      collectedCount: 10,
      visibleCounts: new Map([[AssessmentEval.Code, 8]]),
      runCounts: [
        {
          eval: AssessmentEval.Code,
          status: AssessmentEvalRunStatus.Completed,
          level: 3,
          count: 4,
        },
        {
          eval: AssessmentEval.Code,
          status: AssessmentEvalRunStatus.Completed,
          level: null,
          count: 1,
        },
        {
          eval: AssessmentEval.Code,
          status: AssessmentEvalRunStatus.Failed,
          level: null,
          count: 1,
        },
        {
          eval: AssessmentEval.Steering,
          status: AssessmentEvalRunStatus.Completed,
          level: 5,
          count: 9,
        },
      ],
    });
    const [panel] = panels;

    expect(panels).toHaveLength(1);
    expect(panel?.counts[EvalDistributionBucket.Level3]).toBe(4);
    expect(panel?.counts[EvalDistributionBucket.Failed]).toBe(2);
    expect(panel?.counts[EvalDistributionBucket.NotRun]).toBe(2);
    expect(panel?.offCount).toBe(2);
    expect(levelCountMax).toBe(4);
  });

  test("counts a run in calibration in its own bucket, never as not run or toward the level maximum", () => {
    const { panels, levelCountMax } = bucketEvalDistributions({
      collectedCount: 6,
      visibleCounts: new Map([
        [AssessmentEval.Code, 6],
        [AssessmentEval.Steering, 6],
      ]),
      runCounts: [
        {
          eval: AssessmentEval.Code,
          status: AssessmentEvalRunStatus.Completed,
          level: 2,
          count: 2,
        },
        {
          eval: AssessmentEval.Steering,
          status: AssessmentEvalRunStatus.Completed,
          level: 4,
          count: 5,
        },
      ],
    });
    const steering = panels.find(
      (panel) => panel.eval === AssessmentEval.Steering,
    );

    expect(steering?.counts[EvalDistributionBucket.InCalibration]).toBe(5);
    expect(steering?.counts[EvalDistributionBucket.Level4]).toBe(0);
    expect(steering?.counts[EvalDistributionBucket.NotRun]).toBe(1);
    expect(levelCountMax).toBe(2);
  });
});
