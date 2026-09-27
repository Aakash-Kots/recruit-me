import { describe, expect, test } from "vitest";
import { ASSESSMENT_DEADLINE_ENFORCED_FROM } from "@/lib/constants/assessments";
import {
  AssessmentClockState,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import { resolveAssessmentClock } from "@/lib/helpers/assessments/resolve-assessment-clock";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const EXPIRES_AT = new Date("2026-01-10T00:00:00.000Z");
const ENFORCED_DUE_AT = new Date("2026-10-01T00:00:00.000Z");
const UNENFORCED_DUE_AT = new Date("2026-01-01T00:00:00.000Z");
const START_BY = new Date("2026-10-02T09:00:00.000Z");

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("resolveAssessmentClock", () => {
  test("invited is on time one millisecond before the invitation expires", () => {
    expect(
      resolveAssessmentClock({
        assessment: {
          status: AssessmentStatus.Invited,
          dueAt: null,
          startBy: null,
        },
        invitation: { expiresAt: EXPIRES_AT },
        now: new Date(EXPIRES_AT.getTime() - 1),
      }),
    ).toBe(AssessmentClockState.OnTime);
  });

  test("invited flips to invitation expired exactly at the expiry", () => {
    expect(
      resolveAssessmentClock({
        assessment: {
          status: AssessmentStatus.Invited,
          dueAt: null,
          startBy: null,
        },
        invitation: { expiresAt: EXPIRES_AT },
        now: EXPIRES_AT,
      }),
    ).toBe(AssessmentClockState.InvitationExpired);
  });

  test("invited with no invitation is on time even with a past dueAt", () => {
    expect(
      resolveAssessmentClock({
        assessment: {
          status: AssessmentStatus.Invited,
          dueAt: new Date("2020-01-01T00:00:00.000Z"),
          startBy: null,
        },
        invitation: null,
        now: new Date("2026-01-01T00:00:00.000Z"),
      }),
    ).toBe(AssessmentClockState.OnTime);
  });

  test("invited ignores an already-passed dueAt while the invitation is open", () => {
    expect(
      resolveAssessmentClock({
        assessment: {
          status: AssessmentStatus.Invited,
          dueAt: ENFORCED_DUE_AT,
          startBy: null,
        },
        invitation: { expiresAt: new Date("2026-12-01T00:00:00.000Z") },
        now: new Date("2026-10-15T00:00:00.000Z"),
      }),
    ).toBe(AssessmentClockState.OnTime);
  });

  test.each([AssessmentStatus.Accepted, AssessmentStatus.InProgress])(
    "%s is on time one millisecond before an enforced dueAt",
    (status) => {
      expect(
        resolveAssessmentClock({
          assessment: { status, dueAt: ENFORCED_DUE_AT, startBy: null },
          invitation: null,
          now: new Date(ENFORCED_DUE_AT.getTime() - 1),
        }),
      ).toBe(AssessmentClockState.OnTime);
    },
  );

  test.each([AssessmentStatus.Accepted, AssessmentStatus.InProgress])(
    "%s flips to deadline passed exactly at an enforced dueAt",
    (status) => {
      expect(
        resolveAssessmentClock({
          assessment: { status, dueAt: ENFORCED_DUE_AT, startBy: null },
          invitation: null,
          now: ENFORCED_DUE_AT,
        }),
      ).toBe(AssessmentClockState.DeadlinePassed);
    },
  );

  test("an unenforced dueAt (legacy, before ASSESSMENT_DEADLINE_ENFORCED_FROM) never passes", () => {
    expect(UNENFORCED_DUE_AT.getTime()).toBeLessThan(
      ASSESSMENT_DEADLINE_ENFORCED_FROM.getTime(),
    );
    expect(
      resolveAssessmentClock({
        assessment: {
          status: AssessmentStatus.Accepted,
          dueAt: UNENFORCED_DUE_AT,
          startBy: null,
        },
        invitation: null,
        now: new Date("2027-01-01T00:00:00.000Z"),
      }),
    ).toBe(AssessmentClockState.OnTime);
  });

  test("ready is on time one millisecond before startBy", () => {
    expect(
      resolveAssessmentClock({
        assessment: {
          status: AssessmentStatus.Ready,
          dueAt: null,
          startBy: START_BY,
        },
        invitation: null,
        now: new Date(START_BY.getTime() - 1),
      }),
    ).toBe(AssessmentClockState.OnTime);
  });

  test("ready flips to deadline passed exactly at startBy", () => {
    expect(
      resolveAssessmentClock({
        assessment: {
          status: AssessmentStatus.Ready,
          dueAt: null,
          startBy: START_BY,
        },
        invitation: null,
        now: START_BY,
      }),
    ).toBe(AssessmentClockState.DeadlinePassed);
  });

  test("ready with no startBy is always on time", () => {
    expect(
      resolveAssessmentClock({
        assessment: { status: AssessmentStatus.Ready, dueAt: null, startBy: null },
        invitation: null,
        now: new Date("2030-01-01T00:00:00.000Z"),
      }),
    ).toBe(AssessmentClockState.OnTime);
  });

  test.each([
    AssessmentStatus.Submitted,
    AssessmentStatus.Completed,
    AssessmentStatus.Declined,
    AssessmentStatus.Expired,
    AssessmentStatus.Cancelled,
  ])("%s is always on time regardless of the deadlines", (status) => {
    expect(
      resolveAssessmentClock({
        assessment: {
          status,
          dueAt: new Date("2020-01-01T00:00:00.000Z"),
          startBy: new Date("2020-01-01T00:00:00.000Z"),
        },
        invitation: { expiresAt: new Date("2020-01-01T00:00:00.000Z") },
        now: new Date("2026-01-01T00:00:00.000Z"),
      }),
    ).toBe(AssessmentClockState.OnTime);
  });
});
