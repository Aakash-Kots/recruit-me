import { describe, expect, test } from "vitest";
import { AssessmentStatus } from "@/lib/enums/assessments";
import { buildOverviewStats } from "@/lib/helpers/organizations/build-overview-stats";
import { buildAssessment } from "./_build-overview-inputs";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildOverviewStats", () => {
  test("passes the active candidate count through", () => {
    expect(
      buildOverviewStats({
        activeCandidateCount: 7,
        assessments: [],
      }).activeCandidateCount,
    ).toBe(7);
  });

  test("counts a submitted assessment as awaiting review and never as live", () => {
    const stats = buildOverviewStats({
      activeCandidateCount: 0,
      assessments: [
        buildAssessment({ id: "a1", status: AssessmentStatus.Invited }),
        buildAssessment({ id: "a2", status: AssessmentStatus.Accepted }),
        buildAssessment({ id: "a3", status: AssessmentStatus.InProgress }),
        buildAssessment({ id: "a4", status: AssessmentStatus.Submitted }),
        buildAssessment({ id: "a5", status: AssessmentStatus.Completed }),
        buildAssessment({ id: "a6", status: AssessmentStatus.Expired }),
      ],
    });
    expect(stats.liveAssessmentCount).toBe(3);
    expect(stats.awaitingReviewCount).toBe(1);
  });
});
