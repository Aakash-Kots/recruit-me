import { describe, expect, test } from "vitest";
import { AssessmentStatus } from "@/lib/enums/assessments";
import { buildOverviewRoleProgress } from "@/lib/helpers/organizations/build-overview-role-progress";
import { buildAssessment } from "./_build-overview-inputs";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildOverviewRoleProgress", () => {
  test("counts submissions to review and live attempts per role", () => {
    const progress = buildOverviewRoleProgress({
      assessments: [
        buildAssessment({ id: "a1", status: AssessmentStatus.Submitted, roleAssessmentId: "ra-1" }),
        buildAssessment({ id: "a2", status: AssessmentStatus.InProgress, roleAssessmentId: "ra-1" }),
        buildAssessment({ id: "a3", status: AssessmentStatus.Invited, roleAssessmentId: "ra-2" }),
        buildAssessment({ id: "a4", status: AssessmentStatus.Completed, roleAssessmentId: "ra-3" }),
      ],
      roleIdByRoleAssessmentId: new Map([
        ["ra-1", "role-a"],
        ["ra-2", "role-a"],
        ["ra-3", "role-b"],
      ]),
    });
    expect(progress.get("role-a")).toEqual({ toReviewCount: 1, inProgressCount: 2 });
    expect(progress.get("role-b")).toEqual({ toReviewCount: 0, inProgressCount: 0 });
  });

  test("skips an attempt whose role assessment is not mapped", () => {
    const progress = buildOverviewRoleProgress({
      assessments: [
        buildAssessment({ id: "a1", status: AssessmentStatus.Submitted, roleAssessmentId: "ra-gone" }),
      ],
      roleIdByRoleAssessmentId: new Map(),
    });
    expect(progress.size).toBe(0);
  });
});
