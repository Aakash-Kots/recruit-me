import { describe, expect, test } from "vitest";
import { issueAssessmentSchema, timeZoneSchema } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ISSUE_ASSESSMENT = {
  organizationId: "org-1",
  roleCandidateId: "role-candidate-1",
  roleAssessmentId: "ra-1",
  invitationExpiresAt: "2026-01-08T00:00:00.000Z",
  dueAt: null,
  timeZone: "America/Los_Angeles",
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("timeZoneSchema", () => {
  test("accepts a real IANA zone", () => {
    expect(timeZoneSchema.safeParse("America/Los_Angeles").success).toBe(true);
  });

  test("refuses an unknown zone", () => {
    expect(timeZoneSchema.safeParse("Mars/Base").success).toBe(false);
  });

  test("refuses a zone longer than sixty-four characters", () => {
    expect(timeZoneSchema.safeParse("A".repeat(65)).success).toBe(false);
  });
});

describe("issueAssessmentSchema", () => {
  test("accepts a full valid payload with no due date", () => {
    expect(issueAssessmentSchema.safeParse(ISSUE_ASSESSMENT).success).toBe(
      true,
    );
  });

  test("accepts a full valid payload with an ISO due date", () => {
    expect(
      issueAssessmentSchema.safeParse({
        ...ISSUE_ASSESSMENT,
        dueAt: "2026-01-15T00:00:00.000Z",
      }).success,
    ).toBe(true);
  });

  test("refuses a payload with no invitation expiry", () => {
    const { invitationExpiresAt: _invitationExpiresAt, ...rest } =
      ISSUE_ASSESSMENT;
    expect(issueAssessmentSchema.safeParse(rest).success).toBe(false);
  });

  test("refuses a non-ISO invitation expiry", () => {
    expect(
      issueAssessmentSchema.safeParse({
        ...ISSUE_ASSESSMENT,
        invitationExpiresAt: "not-a-date",
      }).success,
    ).toBe(false);
  });

  test("refuses an invalid time zone", () => {
    expect(
      issueAssessmentSchema.safeParse({
        ...ISSUE_ASSESSMENT,
        timeZone: "Mars/Base",
      }).success,
    ).toBe(false);
  });
});
