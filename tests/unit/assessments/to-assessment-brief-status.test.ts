import { describe, expect, test } from "vitest";
import { AssessmentBriefStatus } from "@/lib/enums/assessments";
import { toAssessmentBriefStatus } from "@/lib/helpers/assessments/to-assessment-brief-status";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toAssessmentBriefStatus", () => {
  test("reads back every stored status", () => {
    expect(toAssessmentBriefStatus("draft")).toBe(AssessmentBriefStatus.Draft);
    expect(toAssessmentBriefStatus("active")).toBe(AssessmentBriefStatus.Active);
    expect(toAssessmentBriefStatus("archived")).toBe(
      AssessmentBriefStatus.Archived,
    );
  });

  test("treats anything unknown as a draft", () => {
    expect(toAssessmentBriefStatus("nonsense")).toBe(
      AssessmentBriefStatus.Draft,
    );
    expect(toAssessmentBriefStatus("")).toBe(AssessmentBriefStatus.Draft);
  });
});
