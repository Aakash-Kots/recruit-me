import { describe, expect, test } from "vitest";
import {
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
        status: AssessmentEvalRunStatus.Completed,
        level: 1,
      }),
    ).toBe(EvalDistributionBucket.Level1);
    expect(
      toEvalDistributionBucket({
        status: AssessmentEvalRunStatus.Completed,
        level: 5,
      }),
    ).toBe(EvalDistributionBucket.Level5);
  });

  test("reads a completed run without a whole level 1–5 as failed", () => {
    for (const level of [null, 0, 6, 2.5]) {
      expect(
        toEvalDistributionBucket({
          status: AssessmentEvalRunStatus.Completed,
          level,
        }),
      ).toBe(EvalDistributionBucket.Failed);
    }
  });

  test("ignores a level on any other status", () => {
    expect(
      toEvalDistributionBucket({
        status: AssessmentEvalRunStatus.CitationFailed,
        level: 4,
      }),
    ).toBe(EvalDistributionBucket.CitationsIncomplete);
    expect(
      toEvalDistributionBucket({
        status: AssessmentEvalRunStatus.Running,
        level: 3,
      }),
    ).toBe(EvalDistributionBucket.Queued);
  });

  test("maps each unscored status to its bucket", () => {
    expect(
      toEvalDistributionBucket({
        status: AssessmentEvalRunStatus.Pending,
        level: null,
      }),
    ).toBe(EvalDistributionBucket.Queued);
    expect(
      toEvalDistributionBucket({
        status: AssessmentEvalRunStatus.Failed,
        level: null,
      }),
    ).toBe(EvalDistributionBucket.Failed);
    expect(
      toEvalDistributionBucket({
        status: AssessmentEvalRunStatus.Skipped,
        level: null,
      }),
    ).toBe(EvalDistributionBucket.Skipped);
    expect(
      toEvalDistributionBucket({
        status: AssessmentEvalRunStatus.NotAssessable,
        level: null,
      }),
    ).toBe(EvalDistributionBucket.NotAssessable);
  });
});
