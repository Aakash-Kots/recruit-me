import { describe, expect, test } from "vitest";
import { SUCCESS_CRITERION_LINT_MESSAGES } from "@/lib/constants/success-criteria";
import { SuccessCriterionLintKind } from "@/lib/enums/success-criteria";
import { pickCriterionLintHint } from "@/lib/helpers/assessments/pick-criterion-lint-hint";
import type { StoredCriterionLintFlag } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SENT_TEXT = "Exports reports as PDF files";

const MODEL_FLAG: StoredCriterionLintFlag = {
  flag: {
    index: 0,
    kind: SuccessCriterionLintKind.NotInBrief,
    message: "The brief never mentions PDF export.",
    rewrite: "Exports reports as CSV files",
  },
  sentText: SENT_TEXT,
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("pickCriterionLintHint", () => {
  test("shows the model flag while the row's text is unchanged", () => {
    expect(
      pickCriterionLintHint({ text: SENT_TEXT, modelFlag: MODEL_FLAG }),
    ).toEqual({
      kind: SuccessCriterionLintKind.NotInBrief,
      message: "The brief never mentions PDF export.",
      rewrite: "Exports reports as CSV files",
    });
  });

  test("drops the model flag once the row is edited", () => {
    expect(
      pickCriterionLintHint({
        text: "Exports reports as CSV files",
        modelFlag: MODEL_FLAG,
      }),
    ).toBeNull();
  });

  test("falls back to the local lint when the model flag is stale", () => {
    expect(
      pickCriterionLintHint({ text: "Code is clean", modelFlag: MODEL_FLAG }),
    ).toEqual({
      kind: SuccessCriterionLintKind.QualityStatement,
      message:
        SUCCESS_CRITERION_LINT_MESSAGES[
          SuccessCriterionLintKind.QualityStatement
        ],
      rewrite: null,
    });
  });

  test("returns null when neither lint fires", () => {
    expect(
      pickCriterionLintHint({
        text: "Adds rate limiting to the login route",
        modelFlag: null,
      }),
    ).toBeNull();
  });
});
