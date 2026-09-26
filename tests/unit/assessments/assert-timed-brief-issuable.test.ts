import { describe, expect, test } from "vitest";
import { AssessmentFormat } from "@/lib/enums/assessments";
import {
  AssessmentTimedDueAtNotAllowedError,
  AssessmentTimedFormatUnavailableError,
} from "@/lib/errors/assessments";
import { assertTimedBriefIssuable } from "@/lib/helpers/assessments/assert-timed-brief-issuable";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("assertTimedBriefIssuable", () => {
  test("lets a take-home through with or without a due date", () => {
    for (const hasDueAt of [true, false]) {
      expect(() =>
        assertTimedBriefIssuable({
          format: AssessmentFormat.TakeHome,
          hasDueAt,
        }),
      ).not.toThrow();
    }
  });

  test("refuses a due date on a timed brief", () => {
    expect(() =>
      assertTimedBriefIssuable({
        format: AssessmentFormat.Timed,
        hasDueAt: true,
      }),
    ).toThrow(AssessmentTimedDueAtNotAllowedError);
  });

  test("refuses a timed brief with no due date while Start is unavailable", () => {
    expect(() =>
      assertTimedBriefIssuable({
        format: AssessmentFormat.Timed,
        hasDueAt: false,
      }),
    ).toThrow(AssessmentTimedFormatUnavailableError);
  });
});
