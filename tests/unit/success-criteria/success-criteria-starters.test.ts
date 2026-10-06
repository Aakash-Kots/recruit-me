import { describe, expect, test } from "vitest";
import { SUCCESS_CRITERIA_STARTERS } from "@/lib/constants/code-task-types";
import { SUCCESS_CRITERION_TEXT_MAX_CHARS } from "@/lib/constants/success-criteria";
import { CodeTaskType } from "@/lib/enums/assessments";
import { lintSuccessCriterion } from "@/lib/helpers/assessments/lint-success-criterion";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("SUCCESS_CRITERIA_STARTERS", () => {
  test("has starters for every task type", () => {
    expect(Object.keys(SUCCESS_CRITERIA_STARTERS).sort()).toEqual(
      Object.values(CodeTaskType).sort(),
    );
  });

  test.each(
    Object.values(SUCCESS_CRITERIA_STARTERS).flatMap((starters) =>
      starters.map((starter) => starter.text),
    ),
  )("passes the local lint: %s", (text) => {
    expect(lintSuccessCriterion(text)).toBeNull();
    expect(text.length).toBeLessThanOrEqual(SUCCESS_CRITERION_TEXT_MAX_CHARS);
  });
});
