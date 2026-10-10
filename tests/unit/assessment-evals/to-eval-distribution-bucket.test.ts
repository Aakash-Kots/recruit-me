import { describe, expect, test } from "vitest";
import {
  AssessmentEval,
  AssessmentEvalRunStatus,
  EvalDistributionBucket,
} from "@/lib/enums/assessment-evals";
import { toEvalDistributionBucket } from "@/lib/helpers/assessment-evals/to-eval-distribution-bucket";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toEvalDistributionBucket", () => {
  test("puts a completed run in its level's bucket", () => {
    expect(
      toEvalDistributionBucket({
        eval: AssessmentEval.Code,
        status: AssessmentEvalRunStatus.Completed,
        level: 1,
      }),
    ).toBe(EvalDistributionBucket.Level1);
    expect(
      toEvalDistributionBucket({
        eval: AssessmentEval.Code,
        status: AssessmentEvalRunStatus.Completed,
        level: 5,
      }),
    ).toBe(EvalDistributionBucket.Level5);
  });

  test("reads a completed run without a whole level 1–5 as failed", () => {
    for (const level of [null, 0, 6, 2.5]) {
      expect(
        toEvalDistributionBucket({
          eval: AssessmentEval.Code,
          status: AssessmentEvalRunStatus.Completed,
          level,
        }),
      ).toBe(EvalDistributionBucket.Failed);
    }
  });

  test("puts a completed run of an eval in calibration in its own bucket, whatever its level", () => {
    for (const level of [null, 1, 4]) {
      expect(
        toEvalDistributionBucket({
          eval: AssessmentEval.Steering,
          status: AssessmentEvalRunStatus.Completed,
          level,
        }),
      ).toBe(EvalDistributionBucket.InCalibration);
    }
  });

  test("buckets every other status of an eval in calibration as usual", () => {
    expect(
      toEvalDistributionBucket({
        eval: AssessmentEval.Steering,
        status: AssessmentEvalRunStatus.NotAssessable,
        level: null,
      }),
    ).toBe(EvalDistributionBucket.NotAssessable);
  });

  test("ignores a level on any other status", () => {
    expect(
      toEvalDistributionBucket({
        eval: AssessmentEval.Code,
        status: AssessmentEvalRunStatus.CitationFailed,
        level: 4,
      }),
    ).toBe(EvalDistributionBucket.CitationsIncomplete);
    expect(
      toEvalDistributionBucket({
        eval: AssessmentEval.Code,
        status: AssessmentEvalRunStatus.Running,
        level: 3,
      }),
    ).toBe(EvalDistributionBucket.Queued);
  });

  test("maps each unscored status to its bucket", () => {
    expect(
      toEvalDistributionBucket({
        eval: AssessmentEval.Code,
        status: AssessmentEvalRunStatus.Pending,
        level: null,
      }),
    ).toBe(EvalDistributionBucket.Queued);
    expect(
      toEvalDistributionBucket({
        eval: AssessmentEval.Code,
        status: AssessmentEvalRunStatus.Failed,
        level: null,
      }),
    ).toBe(EvalDistributionBucket.Failed);
    expect(
      toEvalDistributionBucket({
        eval: AssessmentEval.Code,
        status: AssessmentEvalRunStatus.Skipped,
        level: null,
      }),
    ).toBe(EvalDistributionBucket.Skipped);
    expect(
      toEvalDistributionBucket({
        eval: AssessmentEval.Code,
        status: AssessmentEvalRunStatus.NotAssessable,
        level: null,
      }),
    ).toBe(EvalDistributionBucket.NotAssessable);
  });
});
