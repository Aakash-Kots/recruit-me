import { describe, expect, test } from "vitest";
import { AssessmentClockState, AssessmentFormat } from "@/lib/enums/assessments";
import { isAssessmentOverdue } from "@/lib/helpers/assessments/is-assessment-overdue";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("isAssessmentOverdue", () => {
  test("a take-home past its due date is overdue", () => {
    expect(
      isAssessmentOverdue({
        format: AssessmentFormat.TakeHome,
        clock: AssessmentClockState.DeadlinePassed,
      }),
    ).toBe(true);
  });

  test("a timed row past its deadline is being collected or expired, not overdue", () => {
    expect(
      isAssessmentOverdue({
        format: AssessmentFormat.Timed,
        clock: AssessmentClockState.DeadlinePassed,
      }),
    ).toBe(false);
  });

  test("nothing before its deadline is overdue", () => {
    for (const format of [AssessmentFormat.TakeHome, AssessmentFormat.Timed]) {
      for (const clock of Object.values(AssessmentClockState).filter(
        (state) => state !== AssessmentClockState.DeadlinePassed,
      )) {
        expect(isAssessmentOverdue({ format, clock })).toBe(false);
      }
    }
  });
});
