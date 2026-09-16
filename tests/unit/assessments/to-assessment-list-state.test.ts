import { describe, expect, test } from "vitest";
import { AssessmentListState } from "@/lib/enums/assessments";
import { toAssessmentListState } from "@/lib/helpers/assessments/to-assessment-list-state";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toAssessmentListState", () => {
  test("reads closed as the closed tab", () => {
    expect(toAssessmentListState("closed")).toBe(AssessmentListState.Closed);
  });

  test("reads open or a missing param as the open tab", () => {
    expect(toAssessmentListState("open")).toBe(AssessmentListState.Open);
    expect(toAssessmentListState(undefined)).toBe(AssessmentListState.Open);
  });

  test("falls back to the open tab for anything it does not recognise", () => {
    expect(toAssessmentListState("")).toBe(AssessmentListState.Open);
    expect(toAssessmentListState("archived")).toBe(AssessmentListState.Open);
    expect(toAssessmentListState("Closed")).toBe(AssessmentListState.Open);
  });

  test("falls back to the open tab when the param is repeated", () => {
    expect(toAssessmentListState(["closed", "closed"])).toBe(
      AssessmentListState.Open,
    );
  });
});
