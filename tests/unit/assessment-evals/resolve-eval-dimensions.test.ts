import { describe, expect, test } from "vitest";
import {
  CODE_DIMENSION_DEFINITIONS,
  STEERING_DIMENSIONS,
} from "@/lib/constants/assessment-evals";
import { CODE_EVAL_PROFILES } from "@/lib/constants/code-eval-profiles";
import { AssessmentEval, CodeDimension } from "@/lib/enums/assessment-evals";
import { CodeTaskType } from "@/lib/enums/assessments";
import { resolveEvalDimensions } from "@/lib/helpers/assessment-evals/resolve-eval-dimensions";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("resolveEvalDimensions", () => {
  test("reads an untyped Code eval as General", () => {
    expect(
      resolveEvalDimensions({ eval: AssessmentEval.Code, codeTaskType: null }),
    ).toEqual(
      CODE_EVAL_PROFILES[CodeTaskType.General].dimensions.map(
        ({ key }) => CODE_DIMENSION_DEFINITIONS[key],
      ),
    );
  });

  test("orders a typed Code eval by its profile, with catalog labels", () => {
    const dimensions = resolveEvalDimensions({
      eval: AssessmentEval.Code,
      codeTaskType: CodeTaskType.BugFix,
    });
    expect(dimensions.map(({ key }) => key)).toEqual([
      CodeDimension.Diagnosis,
      CodeDimension.RegressionProtection,
      CodeDimension.ChangeFootprint,
      CodeDimension.Readability,
    ]);
    expect(dimensions[0]).toBe(
      CODE_DIMENSION_DEFINITIONS[CodeDimension.Diagnosis],
    );
  });

  test("ignores the task type for steering", () => {
    expect(
      resolveEvalDimensions({
        eval: AssessmentEval.Steering,
        codeTaskType: CodeTaskType.BugFix,
      }),
    ).toBe(STEERING_DIMENSIONS);
  });
});
