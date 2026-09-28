import { describe, expect, test } from "vitest";
import { AssessmentFollowUpStatus } from "@/lib/enums/assessment-follow-ups";
import { AssessmentStatus } from "@/lib/enums/assessments";
import { isFollowUpEnterable } from "@/lib/helpers/assessment-follow-ups/is-follow-up-enterable";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const CONSENTED_AT = new Date("2026-09-21T10:00:00.000Z");

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("isFollowUpEnterable", () => {
  test("a pending follow-up is entered only once consented to", () => {
    expect(
      isFollowUpEnterable({
        assessmentStatus: AssessmentStatus.Submitted,
        followUp: {
          status: AssessmentFollowUpStatus.Pending,
          consentedAt: null,
        },
      }),
    ).toBe(false);
    expect(
      isFollowUpEnterable({
        assessmentStatus: AssessmentStatus.Submitted,
        followUp: {
          status: AssessmentFollowUpStatus.Pending,
          consentedAt: CONSENTED_AT,
        },
      }),
    ).toBe(true);
  });

  test("a take under way is re-enterable", () => {
    expect(
      isFollowUpEnterable({
        assessmentStatus: AssessmentStatus.Submitted,
        followUp: {
          status: AssessmentFollowUpStatus.InProgress,
          consentedAt: CONSENTED_AT,
        },
      }),
    ).toBe(true);
  });

  test.each([
    AssessmentFollowUpStatus.Completed,
    AssessmentFollowUpStatus.Expired,
  ])("a %s follow-up is closed", (status) => {
    expect(
      isFollowUpEnterable({
        assessmentStatus: AssessmentStatus.Submitted,
        followUp: { status, consentedAt: CONSENTED_AT },
      }),
    ).toBe(false);
  });

  test("a completed attempt or one without a follow-up is refused", () => {
    expect(
      isFollowUpEnterable({
        assessmentStatus: AssessmentStatus.Completed,
        followUp: {
          status: AssessmentFollowUpStatus.Pending,
          consentedAt: CONSENTED_AT,
        },
      }),
    ).toBe(false);
    expect(
      isFollowUpEnterable({
        assessmentStatus: AssessmentStatus.Submitted,
        followUp: null,
      }),
    ).toBe(false);
  });
});
