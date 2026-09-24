import { describe, expect, test } from "vitest";
import { AssessmentStatus } from "@/lib/enums/assessments";
import { pickSelectedAssessment } from "@/lib/helpers/assessments/pick-selected-assessment";
import { buildAssessment } from "../organizations/_build-overview-inputs";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ASSESSMENTS = [
  buildAssessment({ id: "first", status: AssessmentStatus.InProgress }),
  buildAssessment({ id: "second", status: AssessmentStatus.Completed }),
];

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("pickSelectedAssessment", () => {
  test("opens the requested assessment when it is the candidate's", () => {
    expect(
      pickSelectedAssessment({
        assessments: ASSESSMENTS,
        requestedAssessmentId: "second",
      })?.id,
    ).toBe("second");
  });

  test("falls back to the first when the request names someone else's", () => {
    expect(
      pickSelectedAssessment({
        assessments: ASSESSMENTS,
        requestedAssessmentId: "elsewhere",
      })?.id,
    ).toBe("first");
  });

  test("falls back to the first when nothing is requested", () => {
    expect(
      pickSelectedAssessment({
        assessments: ASSESSMENTS,
        requestedAssessmentId: undefined,
      })?.id,
    ).toBe("first");
  });

  test("is null when the candidate has no assessments", () => {
    expect(
      pickSelectedAssessment({ assessments: [], requestedAssessmentId: "first" }),
    ).toBeNull();
  });
});
