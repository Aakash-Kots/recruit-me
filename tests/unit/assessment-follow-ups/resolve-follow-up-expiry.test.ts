import { addMinutes } from "date-fns";
import { describe, expect, test } from "vitest";
import { AssessmentFollowUpStatus } from "@/lib/enums/assessment-follow-ups";
import { AssessmentDeadlineJobDecision } from "@/lib/enums/assessments";
import { resolveFollowUpExpiry } from "@/lib/helpers/assessment-follow-ups/resolve-follow-up-expiry";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const DUE_AT = new Date("2026-09-22T10:00:00.000Z");
const TOTAL_SUGGESTED_MINUTES = 15;

const PENDING = {
  status: AssessmentFollowUpStatus.Pending,
  dueAt: DUE_AT,
  startedAt: null,
  totalSuggestedMinutes: TOTAL_SUGGESTED_MINUTES,
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("resolveFollowUpExpiry", () => {
  test("a pending follow-up is not yet due before its due date", () => {
    expect(
      resolveFollowUpExpiry({ ...PENDING, now: addMinutes(DUE_AT, -1) }),
    ).toEqual({
      decision: AssessmentDeadlineJobDecision.NotYetDue,
      expiresAt: DUE_AT,
    });
  });

  test("a pending follow-up closes at its due date", () => {
    expect(resolveFollowUpExpiry({ ...PENDING, now: DUE_AT })).toEqual({
      decision: AssessmentDeadlineJobDecision.Act,
      expiresAt: DUE_AT,
    });
  });

  test("a take begun just before the due date keeps twice its suggested time", () => {
    const startedAt = addMinutes(DUE_AT, -1);
    const takeLimit = addMinutes(startedAt, TOTAL_SUGGESTED_MINUTES * 2);

    expect(
      resolveFollowUpExpiry({
        ...PENDING,
        status: AssessmentFollowUpStatus.InProgress,
        startedAt,
        now: DUE_AT,
      }),
    ).toEqual({
      decision: AssessmentDeadlineJobDecision.NotYetDue,
      expiresAt: takeLimit,
    });
  });

  test("a take past its time limit closes", () => {
    const startedAt = addMinutes(DUE_AT, -1);
    const takeLimit = addMinutes(startedAt, TOTAL_SUGGESTED_MINUTES * 2);

    expect(
      resolveFollowUpExpiry({
        ...PENDING,
        status: AssessmentFollowUpStatus.InProgress,
        startedAt,
        now: takeLimit,
      }).decision,
    ).toBe(AssessmentDeadlineJobDecision.Act);
  });

  test("a take begun early still closes at the due date", () => {
    expect(
      resolveFollowUpExpiry({
        ...PENDING,
        status: AssessmentFollowUpStatus.InProgress,
        startedAt: addMinutes(DUE_AT, -600),
        now: DUE_AT,
      }),
    ).toEqual({
      decision: AssessmentDeadlineJobDecision.Act,
      expiresAt: DUE_AT,
    });
  });

  test.each([
    AssessmentFollowUpStatus.Completed,
    AssessmentFollowUpStatus.Expired,
  ])("a %s follow-up is already settled", (status) => {
    expect(
      resolveFollowUpExpiry({ ...PENDING, status, now: DUE_AT }).decision,
    ).toBe(AssessmentDeadlineJobDecision.AlreadySettled);
  });
});
