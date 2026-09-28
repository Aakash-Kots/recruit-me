import { addMilliseconds } from "date-fns";
import { describe, expect, test } from "vitest";
import { ASSESSMENT_BOUNDARY_POLL_MS } from "@/lib/constants/assessments";
import { AssessmentFollowUpStatus } from "@/lib/enums/assessment-follow-ups";
import { resolveFollowUpRefreshAt } from "@/lib/helpers/assessment-follow-ups/resolve-follow-up-refresh-at";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const EXPIRES_AT = new Date("2026-09-22T10:00:00.000Z");
const BEFORE = new Date("2026-09-22T09:00:00.000Z");
const AFTER = new Date("2026-09-22T10:00:05.000Z");

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("resolveFollowUpRefreshAt", () => {
  test("an attempt without a follow-up never refreshes for one", () => {
    expect(
      resolveFollowUpRefreshAt({ followUp: null, now: BEFORE }),
    ).toBeNull();
  });

  test.each([
    AssessmentFollowUpStatus.Pending,
    AssessmentFollowUpStatus.InProgress,
  ])("a %s follow-up refreshes when it closes", (status) => {
    expect(
      resolveFollowUpRefreshAt({
        followUp: { status, expiresAt: EXPIRES_AT },
        now: BEFORE,
      }),
    ).toEqual(EXPIRES_AT);
  });

  test("an open follow-up past its close polls until the job settles it", () => {
    expect(
      resolveFollowUpRefreshAt({
        followUp: {
          status: AssessmentFollowUpStatus.Pending,
          expiresAt: EXPIRES_AT,
        },
        now: AFTER,
      }),
    ).toEqual(addMilliseconds(AFTER, ASSESSMENT_BOUNDARY_POLL_MS));
  });

  test.each([
    AssessmentFollowUpStatus.Completed,
    AssessmentFollowUpStatus.Expired,
  ])("a %s follow-up never refreshes", (status) => {
    expect(
      resolveFollowUpRefreshAt({
        followUp: { status, expiresAt: EXPIRES_AT },
        now: BEFORE,
      }),
    ).toBeNull();
  });
});
