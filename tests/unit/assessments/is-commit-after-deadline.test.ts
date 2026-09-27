import { addMilliseconds } from "date-fns";
import { describe, expect, test } from "vitest";
import { ASSESSMENT_DEADLINE_GRACE_MS } from "@/lib/constants/assessments";
import { isCommitAfterDeadline } from "@/lib/helpers/assessments/is-commit-after-deadline";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const DUE_AT = new Date("2026-09-20T12:00:00.000Z");

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("isCommitAfterDeadline", () => {
  test("never flags a walk with no push receipt", () => {
    expect(
      isCommitAfterDeadline({
        timedDueAt: DUE_AT.toISOString(),
        receivedAt: null,
      }),
    ).toBe(false);
  });

  test("never flags a take-home or an unstarted row", () => {
    expect(
      isCommitAfterDeadline({
        timedDueAt: null,
        receivedAt: addMilliseconds(DUE_AT, 60_000),
      }),
    ).toBe(false);
  });

  test("does not flag a push received before the deadline", () => {
    expect(
      isCommitAfterDeadline({
        timedDueAt: DUE_AT.toISOString(),
        receivedAt: addMilliseconds(DUE_AT, -1),
      }),
    ).toBe(false);
  });

  test("flags a push received exactly at the deadline", () => {
    expect(
      isCommitAfterDeadline({
        timedDueAt: DUE_AT.toISOString(),
        receivedAt: DUE_AT,
      }),
    ).toBe(true);
  });

  test("flags a push inside the grace, which is collected but still late", () => {
    expect(
      isCommitAfterDeadline({
        timedDueAt: DUE_AT.toISOString(),
        receivedAt: addMilliseconds(DUE_AT, ASSESSMENT_DEADLINE_GRACE_MS - 1),
      }),
    ).toBe(true);
  });
});
