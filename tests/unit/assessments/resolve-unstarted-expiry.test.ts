import { addMilliseconds } from "date-fns";
import { describe, expect, test } from "vitest";
import { ASSESSMENT_DEADLINE_GRACE_MS } from "@/lib/constants/assessments";
import {
  AssessmentDeadlineJobDecision,
  AssessmentFormat,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import { resolveUnstartedExpiry } from "@/lib/helpers/assessments/resolve-unstarted-expiry";
import type { ResolveUnstartedExpiryInput } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const START_BY = new Date("2026-09-20T12:00:00.000Z");
const GRACE_ENDS_AT = addMilliseconds(START_BY, ASSESSMENT_DEADLINE_GRACE_MS);

const DUE_READY: ResolveUnstartedExpiryInput = {
  status: AssessmentStatus.Ready,
  format: AssessmentFormat.Timed,
  rowStartBy: START_BY,
  eventStartBy: START_BY,
  now: GRACE_ENDS_AT,
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("resolveUnstartedExpiry", () => {
  test("acts on a ready row once the grace has run out", () => {
    expect(resolveUnstartedExpiry(DUE_READY)).toBe(
      AssessmentDeadlineJobDecision.Act,
    );
  });

  test("acts on an accepted row whose provisioning never finished", () => {
    expect(
      resolveUnstartedExpiry({
        ...DUE_READY,
        status: AssessmentStatus.Accepted,
      }),
    ).toBe(AssessmentDeadlineJobDecision.Act);
  });

  test("is not yet due a millisecond before the grace runs out", () => {
    expect(
      resolveUnstartedExpiry({
        ...DUE_READY,
        now: addMilliseconds(GRACE_ENDS_AT, -1),
      }),
    ).toBe(AssessmentDeadlineJobDecision.NotYetDue);
  });

  test("is stale when the row's start-by moved", () => {
    expect(
      resolveUnstartedExpiry({
        ...DUE_READY,
        rowStartBy: addMilliseconds(START_BY, 60_000),
      }),
    ).toBe(AssessmentDeadlineJobDecision.Stale);
  });

  test("is stale for a take-home or a row with no start-by", () => {
    expect(
      resolveUnstartedExpiry({
        ...DUE_READY,
        format: AssessmentFormat.TakeHome,
      }),
    ).toBe(AssessmentDeadlineJobDecision.Stale);
    expect(resolveUnstartedExpiry({ ...DUE_READY, rowStartBy: null })).toBe(
      AssessmentDeadlineJobDecision.Stale,
    );
  });

  test("is settled once the candidate started", () => {
    expect(
      resolveUnstartedExpiry({
        ...DUE_READY,
        status: AssessmentStatus.InProgress,
      }),
    ).toBe(AssessmentDeadlineJobDecision.AlreadySettled);
  });

  test("is settled by a cancel", () => {
    expect(
      resolveUnstartedExpiry({
        ...DUE_READY,
        status: AssessmentStatus.Cancelled,
      }),
    ).toBe(AssessmentDeadlineJobDecision.AlreadySettled);
  });
});
