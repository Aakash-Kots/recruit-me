import { describe, expect, test } from "vitest";
import {
  AssessmentEval,
  AssessmentEvalRunStatus,
} from "@/lib/enums/assessment-evals";
import { isEvalUpstreamChanged } from "@/lib/helpers/assessment-evals/is-eval-upstream-changed";
import type { EvalChainRun } from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

function codeRun(
  status: AssessmentEvalRunStatus,
  attempt: number,
): EvalChainRun {
  return { runId: "run_code", eval: AssessmentEval.Code, status, attempt };
}

const PINNED_FIRST = { [AssessmentEval.Code]: 1 };

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("isEvalUpstreamChanged", () => {
  test("is true once Code finished a later attempt than the one Steering read", () => {
    expect(
      isEvalUpstreamChanged({
        eval: AssessmentEval.Steering,
        upstreamAttempts: PINNED_FIRST,
        headRuns: [codeRun(AssessmentEvalRunStatus.Completed, 2)],
      }),
    ).toBe(true);
  });

  test("is false while the later Code attempt is still running", () => {
    expect(
      isEvalUpstreamChanged({
        eval: AssessmentEval.Steering,
        upstreamAttempts: PINNED_FIRST,
        headRuns: [codeRun(AssessmentEvalRunStatus.Running, 2)],
      }),
    ).toBe(false);
  });

  test("is false when Code is still on the attempt Steering read", () => {
    expect(
      isEvalUpstreamChanged({
        eval: AssessmentEval.Steering,
        upstreamAttempts: PINNED_FIRST,
        headRuns: [codeRun(AssessmentEvalRunStatus.Completed, 1)],
      }),
    ).toBe(false);
  });

  test("is false with no pinned lineage, no pinned upstream, or no upstreams", () => {
    const headRuns = [codeRun(AssessmentEvalRunStatus.Completed, 2)];

    expect(
      isEvalUpstreamChanged({
        eval: AssessmentEval.Steering,
        upstreamAttempts: null,
        headRuns,
      }),
    ).toBe(false);
    expect(
      isEvalUpstreamChanged({
        eval: AssessmentEval.Steering,
        upstreamAttempts: {},
        headRuns,
      }),
    ).toBe(false);
    expect(
      isEvalUpstreamChanged({
        eval: AssessmentEval.Code,
        upstreamAttempts: PINNED_FIRST,
        headRuns,
      }),
    ).toBe(false);
  });
});
