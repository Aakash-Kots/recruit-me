import { describe, expect, test } from "vitest";
import {
  AssessmentEval,
  AssessmentEvalRunStatus,
} from "@/lib/enums/assessment-evals";
import {
  areEvalUpstreamsSettled,
  findAwaitedEvalUpstream,
} from "@/lib/helpers/assessment-evals/are-eval-upstreams-settled";
import type { EvalChainRun } from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const BOTH_EVALS = [AssessmentEval.Code, AssessmentEval.Steering];

function codeRun(status: AssessmentEvalRunStatus): EvalChainRun {
  return { runId: "run_code", eval: AssessmentEval.Code, status, attempt: 1 };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("areEvalUpstreamsSettled", () => {
  test("opens for an eval with no upstreams", () => {
    expect(
      areEvalUpstreamsSettled({
        eval: AssessmentEval.Code,
        enabledEvals: BOTH_EVALS,
        runs: [],
      }),
    ).toBe(true);
  });

  test("ignores an upstream the assessment did not pin", () => {
    expect(
      areEvalUpstreamsSettled({
        eval: AssessmentEval.Steering,
        enabledEvals: [AssessmentEval.Steering],
        runs: [],
      }),
    ).toBe(true);
  });

  test("stays shut while a pinned upstream has no run on the head", () => {
    expect(
      areEvalUpstreamsSettled({
        eval: AssessmentEval.Steering,
        enabledEvals: BOTH_EVALS,
        runs: [],
      }),
    ).toBe(false);
  });

  test.each([AssessmentEvalRunStatus.Pending, AssessmentEvalRunStatus.Running])(
    "stays shut while the upstream is %s",
    (status) => {
      expect(
        areEvalUpstreamsSettled({
          eval: AssessmentEval.Steering,
          enabledEvals: BOTH_EVALS,
          runs: [codeRun(status)],
        }),
      ).toBe(false);
    },
  );

  test.each([
    AssessmentEvalRunStatus.Completed,
    AssessmentEvalRunStatus.CitationFailed,
    AssessmentEvalRunStatus.Failed,
    AssessmentEvalRunStatus.Skipped,
    AssessmentEvalRunStatus.NotAssessable,
  ])("opens once the upstream is %s", (status) => {
    expect(
      areEvalUpstreamsSettled({
        eval: AssessmentEval.Steering,
        enabledEvals: BOTH_EVALS,
        runs: [codeRun(status)],
      }),
    ).toBe(true);
  });
});

describe("findAwaitedEvalUpstream", () => {
  test("is null for an eval with no upstreams", () => {
    expect(
      findAwaitedEvalUpstream({
        eval: AssessmentEval.Code,
        enabledEvals: BOTH_EVALS,
        runs: [],
      }),
    ).toBeNull();
  });

  test("names Code while it has no run on the head", () => {
    expect(
      findAwaitedEvalUpstream({
        eval: AssessmentEval.Steering,
        enabledEvals: BOTH_EVALS,
        runs: [],
      }),
    ).toBe(AssessmentEval.Code);
  });

  test("names Code while it is in flight", () => {
    expect(
      findAwaitedEvalUpstream({
        eval: AssessmentEval.Steering,
        enabledEvals: BOTH_EVALS,
        runs: [codeRun(AssessmentEvalRunStatus.Running)],
      }),
    ).toBe(AssessmentEval.Code);
  });

  test("is null once Code is terminal", () => {
    expect(
      findAwaitedEvalUpstream({
        eval: AssessmentEval.Steering,
        enabledEvals: BOTH_EVALS,
        runs: [codeRun(AssessmentEvalRunStatus.Failed)],
      }),
    ).toBeNull();
  });

  test("is null when Code isn't enabled", () => {
    expect(
      findAwaitedEvalUpstream({
        eval: AssessmentEval.Steering,
        enabledEvals: [AssessmentEval.Steering],
        runs: [],
      }),
    ).toBeNull();
  });
});
