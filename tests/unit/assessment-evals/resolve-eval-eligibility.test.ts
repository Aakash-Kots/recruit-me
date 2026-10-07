import { describe, expect, test } from "vitest";
import { AssessmentEnvironment } from "@/lib/enums/assessments";
import {
  AssessmentEval,
  AssessmentEvalRunStatus,
  AssessmentEvalSettleReason,
} from "@/lib/enums/assessment-evals";
import { resolveEvalEligibility } from "@/lib/helpers/assessment-evals/resolve-eval-eligibility";
import type { EvalEligibilityInput } from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const BASE_INPUT: EvalEligibilityInput = {
  eval: AssessmentEval.Code,
  environment: AssessmentEnvironment.Local,
  headSha: "b".repeat(40),
  baselineSha: "a".repeat(40),
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("resolveEvalEligibility", () => {
  test("skips every eval when the head is the baseline", () => {
    for (const evalKey of Object.values(AssessmentEval)) {
      expect(
        resolveEvalEligibility({
          ...BASE_INPUT,
          eval: evalKey,
          headSha: BASE_INPUT.baselineSha ?? "",
        }),
      ).toEqual({
        status: AssessmentEvalRunStatus.Skipped,
        reason: AssessmentEvalSettleReason.EmptySubmission,
      });
    }
  });

  test("makes code not assessable without a baseline", () => {
    expect(
      resolveEvalEligibility({ ...BASE_INPUT, baselineSha: null }),
    ).toEqual({
      status: AssessmentEvalRunStatus.NotAssessable,
      reason: AssessmentEvalSettleReason.NoBaseline,
    });
  });

  test("leaves steering pending without a baseline", () => {
    expect(
      resolveEvalEligibility({
        ...BASE_INPUT,
        eval: AssessmentEval.Steering,
        environment: AssessmentEnvironment.OwnHarness,
        baselineSha: null,
      }),
    ).toEqual({ status: AssessmentEvalRunStatus.Pending });
  });

  test("makes steering not assessable on a local assessment", () => {
    expect(
      resolveEvalEligibility({
        ...BASE_INPUT,
        eval: AssessmentEval.Steering,
      }),
    ).toEqual({
      status: AssessmentEvalRunStatus.NotAssessable,
      reason: AssessmentEvalSettleReason.LocalEnvironment,
    });
  });

  test("leaves steering pending on an own-harness assessment", () => {
    expect(
      resolveEvalEligibility({
        ...BASE_INPUT,
        eval: AssessmentEval.Steering,
        environment: AssessmentEnvironment.OwnHarness,
      }),
    ).toEqual({ status: AssessmentEvalRunStatus.Pending });
  });

  test("skips an empty local steering submission rather than calling it local", () => {
    expect(
      resolveEvalEligibility({
        ...BASE_INPUT,
        eval: AssessmentEval.Steering,
        headSha: BASE_INPUT.baselineSha ?? "",
      }),
    ).toEqual({
      status: AssessmentEvalRunStatus.Skipped,
      reason: AssessmentEvalSettleReason.EmptySubmission,
    });
  });

  test("leaves a submission with work in it pending", () => {
    expect(resolveEvalEligibility(BASE_INPUT)).toEqual({
      status: AssessmentEvalRunStatus.Pending,
    });
  });
});
