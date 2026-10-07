import { describe, expect, test } from "vitest";
import {
  AssessmentEval,
  AssessmentEvalRunStatus,
} from "@/lib/enums/assessment-evals";
import { listRequestableEvalRuns } from "@/lib/helpers/assessment-evals/list-requestable-eval-runs";
import type { EvalChainRun } from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const BOTH_EVALS = [AssessmentEval.Code, AssessmentEval.Steering];

function run(
  evalKey: AssessmentEval,
  status: AssessmentEvalRunStatus,
): EvalChainRun {
  return { runId: `run_${evalKey}`, eval: evalKey, status, attempt: 1 };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("listRequestableEvalRuns", () => {
  test("requests only the upstream while both are pending", () => {
    const code = run(AssessmentEval.Code, AssessmentEvalRunStatus.Pending);

    expect(
      listRequestableEvalRuns({
        evals: BOTH_EVALS,
        runs: [
          code,
          run(AssessmentEval.Steering, AssessmentEvalRunStatus.Pending),
        ],
      }),
    ).toEqual([code]);
  });

  test("requests the downstream once its upstream is terminal", () => {
    const steering = run(
      AssessmentEval.Steering,
      AssessmentEvalRunStatus.Pending,
    );

    expect(
      listRequestableEvalRuns({
        evals: BOTH_EVALS,
        runs: [
          run(AssessmentEval.Code, AssessmentEvalRunStatus.Completed),
          steering,
        ],
      }),
    ).toEqual([steering]);
  });

  test("holds the downstream while its upstream is running", () => {
    expect(
      listRequestableEvalRuns({
        evals: BOTH_EVALS,
        runs: [
          run(AssessmentEval.Code, AssessmentEvalRunStatus.Running),
          run(AssessmentEval.Steering, AssessmentEvalRunStatus.Pending),
        ],
      }),
    ).toEqual([]);
  });

  test("never requests a run that is running or terminal", () => {
    expect(
      listRequestableEvalRuns({
        evals: BOTH_EVALS,
        runs: [
          run(AssessmentEval.Code, AssessmentEvalRunStatus.Failed),
          run(AssessmentEval.Steering, AssessmentEvalRunStatus.Running),
        ],
      }),
    ).toEqual([]);
    expect(
      listRequestableEvalRuns({
        evals: BOTH_EVALS,
        runs: [
          run(AssessmentEval.Code, AssessmentEvalRunStatus.Completed),
          run(AssessmentEval.Steering, AssessmentEvalRunStatus.NotAssessable),
        ],
      }),
    ).toEqual([]);
  });
});
