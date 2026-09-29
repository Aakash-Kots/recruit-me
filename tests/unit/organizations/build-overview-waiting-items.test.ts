import { describe, expect, test } from "vitest";
import { AssessmentStatus } from "@/lib/enums/assessments";
import { buildOverviewWaitingItems } from "@/lib/helpers/organizations/build-overview-waiting-items";
import { buildAssessment } from "./_build-overview-inputs";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildOverviewWaitingItems", () => {
  test("keeps live assessments and drops submitted, finished and overdue ones", () => {
    const items = buildOverviewWaitingItems({
      assessments: [
        buildAssessment({ id: "a1", status: AssessmentStatus.Invited }),
        buildAssessment({ id: "a2", status: AssessmentStatus.InProgress }),
        buildAssessment({ id: "a3", status: AssessmentStatus.InProgress, isOverdue: true }),
        buildAssessment({ id: "a4", status: AssessmentStatus.Submitted }),
        buildAssessment({ id: "a5", status: AssessmentStatus.Completed }),
        buildAssessment({ id: "a6", status: AssessmentStatus.Declined }),
      ],
    });
    expect(items.map((item) => item.assessment.id).toSorted()).toEqual(["a1", "a2"]);
  });

  test("puts the soonest deadline first and undated assessments last", () => {
    const items = buildOverviewWaitingItems({
      assessments: [
        buildAssessment({ id: "undated", status: AssessmentStatus.InProgress }),
        buildAssessment({
          id: "later",
          status: AssessmentStatus.InProgress,
          dueAt: new Date("2026-09-20T00:00:00Z"),
        }),
        buildAssessment({
          id: "sooner",
          status: AssessmentStatus.Invited,
          invitationExpiresAt: new Date("2026-09-15T00:00:00Z"),
        }),
      ],
    });
    expect(items.map((item) => item.assessment.id)).toEqual(["sooner", "later", "undated"]);
    expect(items[0]?.deadline).toEqual(new Date("2026-09-15T00:00:00Z"));
    expect(items[2]?.deadline).toBeNull();
  });
});
