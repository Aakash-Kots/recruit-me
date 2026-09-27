import { describe, expect, test } from "vitest";
import { AssessmentFormat, AssessmentStatus } from "@/lib/enums/assessments";
import { resolveNextRefreshAt } from "@/lib/helpers/assessments/resolve-next-refresh-at";
import type { ResolveNextRefreshAtInput } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const START_BY = new Date("2026-09-22T12:00:00.000Z");
const START_BY_PLUS_GRACE = new Date("2026-09-22T12:02:00.000Z");
const DUE_AT = new Date("2026-09-22T15:30:00.000Z");
const DUE_AT_PLUS_GRACE = new Date("2026-09-22T15:32:00.000Z");

const TIMED_READY: ResolveNextRefreshAtInput["assessment"] = {
  status: AssessmentStatus.Ready,
  format: AssessmentFormat.Timed,
  dueAt: null,
  startBy: START_BY,
};

const TIMED_RUNNING: ResolveNextRefreshAtInput["assessment"] = {
  status: AssessmentStatus.InProgress,
  format: AssessmentFormat.Timed,
  dueAt: DUE_AT,
  startBy: START_BY,
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("resolveNextRefreshAt", () => {
  test("an unstarted timed row refreshes when its start window expires", () => {
    expect(
      resolveNextRefreshAt({
        assessment: TIMED_READY,
        now: new Date("2026-09-22T11:00:00.000Z"),
      }),
    ).toEqual(START_BY_PLUS_GRACE);
    expect(
      resolveNextRefreshAt({
        assessment: { ...TIMED_READY, status: AssessmentStatus.Accepted },
        now: new Date("2026-09-22T11:00:00.000Z"),
      }),
    ).toEqual(START_BY_PLUS_GRACE);
  });

  test("a running timed row refreshes when the job collects it", () => {
    expect(
      resolveNextRefreshAt({
        assessment: TIMED_RUNNING,
        now: new Date("2026-09-22T15:00:00.000Z"),
      }),
    ).toEqual(DUE_AT_PLUS_GRACE);
  });

  test("exactly at the boundary it polls, since the job may still be finishing", () => {
    expect(
      resolveNextRefreshAt({ assessment: TIMED_RUNNING, now: DUE_AT_PLUS_GRACE }),
    ).toEqual(new Date("2026-09-22T15:32:10.000Z"));
  });

  test("a millisecond before the boundary it still waits for the boundary", () => {
    expect(
      resolveNextRefreshAt({
        assessment: TIMED_RUNNING,
        now: new Date("2026-09-22T15:31:59.999Z"),
      }),
    ).toEqual(DUE_AT_PLUS_GRACE);
  });

  test("an unstarted row past its window polls too", () => {
    expect(
      resolveNextRefreshAt({
        assessment: TIMED_READY,
        now: new Date("2026-09-22T12:05:00.000Z"),
      }),
    ).toEqual(new Date("2026-09-22T12:05:10.000Z"));
  });

  test("a take-home never refreshes on its own", () => {
    expect(
      resolveNextRefreshAt({
        assessment: { ...TIMED_RUNNING, format: AssessmentFormat.TakeHome },
        now: new Date("2026-09-22T15:00:00.000Z"),
      }),
    ).toBeNull();
  });

  test("a collected or completed timed row has nothing left to wait for", () => {
    for (const status of [AssessmentStatus.Submitted, AssessmentStatus.Completed]) {
      expect(
        resolveNextRefreshAt({
          assessment: { ...TIMED_RUNNING, status },
          now: new Date("2026-09-22T16:00:00.000Z"),
        }),
      ).toBeNull();
    }
  });

  test("a row missing its deadline has no boundary", () => {
    expect(
      resolveNextRefreshAt({
        assessment: { ...TIMED_RUNNING, dueAt: null },
        now: new Date("2026-09-22T15:00:00.000Z"),
      }),
    ).toBeNull();
  });
});
