import { describe, expect, test } from "vitest";
import { AssessmentFormat } from "@/lib/enums/assessments";
import { toAssessmentFormat } from "@/lib/helpers/assessments/to-assessment-format";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toAssessmentFormat", () => {
  test("reads back every stored format", () => {
    expect(toAssessmentFormat("take_home")).toBe(AssessmentFormat.TakeHome);
    expect(toAssessmentFormat("timed")).toBe(AssessmentFormat.Timed);
  });

  test("treats anything unknown as a take-home", () => {
    expect(toAssessmentFormat("nonsense")).toBe(AssessmentFormat.TakeHome);
    expect(toAssessmentFormat("")).toBe(AssessmentFormat.TakeHome);
  });
});
