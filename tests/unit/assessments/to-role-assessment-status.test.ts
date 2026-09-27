import { describe, expect, test } from "vitest";
import { RoleAssessmentStatus } from "@/lib/enums/assessments";
import { toRoleAssessmentStatus } from "@/lib/helpers/assessments/to-role-assessment-status";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toRoleAssessmentStatus", () => {
  test("reads back every stored status", () => {
    expect(toRoleAssessmentStatus("draft")).toBe(RoleAssessmentStatus.Draft);
    expect(toRoleAssessmentStatus("active")).toBe(RoleAssessmentStatus.Active);
    expect(toRoleAssessmentStatus("archived")).toBe(
      RoleAssessmentStatus.Archived,
    );
  });

  test("treats anything unknown as a draft", () => {
    expect(toRoleAssessmentStatus("nonsense")).toBe(
      RoleAssessmentStatus.Draft,
    );
    expect(toRoleAssessmentStatus("")).toBe(RoleAssessmentStatus.Draft);
  });
});
