import { describe, expect, test } from "vitest";
import { AssessmentStatus } from "@/lib/enums/assessments";
import { orderCandidateAssessments } from "@/lib/helpers/assessments/order-candidate-assessments";
import { buildAssessment } from "../organizations/_build-overview-inputs";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("orderCandidateAssessments", () => {
  test("puts unfinished assessments ahead of closed ones, however recent", () => {
    const ordered = orderCandidateAssessments([
      buildAssessment({
        id: "completed",
        status: AssessmentStatus.Completed,
        updatedAt: new Date("2026-09-20T00:00:00Z"),
      }),
      buildAssessment({
        id: "submitted",
        status: AssessmentStatus.Submitted,
        updatedAt: new Date("2026-09-01T00:00:00Z"),
      }),
      buildAssessment({
        id: "declined",
        status: AssessmentStatus.Declined,
        updatedAt: new Date("2026-09-10T00:00:00Z"),
      }),
      buildAssessment({
        id: "invited",
        status: AssessmentStatus.Invited,
        updatedAt: new Date("2026-09-05T00:00:00Z"),
      }),
    ]);

    expect(ordered.map((assessment) => assessment.id)).toEqual([
      "invited",
      "submitted",
      "completed",
      "declined",
    ]);
  });

  test("leaves the input untouched", () => {
    const assessments = [
      buildAssessment({ id: "a", status: AssessmentStatus.Expired }),
      buildAssessment({ id: "b", status: AssessmentStatus.InProgress }),
    ];

    orderCandidateAssessments(assessments);

    expect(assessments.map((assessment) => assessment.id)).toEqual(["a", "b"]);
  });
});
