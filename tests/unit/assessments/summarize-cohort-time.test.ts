import { describe, expect, test } from "vitest";
import {
  AssessmentCollectionReason,
  AssessmentFormat,
} from "@/lib/enums/assessments";
import { summarizeCohortTime } from "@/lib/helpers/assessments/summarize-cohort-time";
import type { CohortTimeRow } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type TimedRowInput = {
  minutesUsed: number;
  timeLimitMinutes: number;
  isTimeUp?: boolean;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const STARTED_AT = new Date("2026-09-10T09:00:00Z");

const MS_PER_MINUTE = 60_000;

const MS_PER_HOUR = 3_600_000;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function buildTimedRow({
  minutesUsed,
  timeLimitMinutes,
  isTimeUp = false,
}: TimedRowInput): CohortTimeRow {
  return {
    format: AssessmentFormat.Timed,
    timeLimitMinutes,
    collectionReason: isTimeUp
      ? AssessmentCollectionReason.TimeExpired
      : AssessmentCollectionReason.Submitted,
    acceptedAt: STARTED_AT,
    startedAt: STARTED_AT,
    submittedAt: new Date(STARTED_AT.getTime() + minutesUsed * MS_PER_MINUTE),
  };
}

function buildTakeHomeRow(hours: number): CohortTimeRow {
  return {
    format: AssessmentFormat.TakeHome,
    timeLimitMinutes: null,
    collectionReason: AssessmentCollectionReason.Submitted,
    acceptedAt: STARTED_AT,
    startedAt: null,
    submittedAt: new Date(STARTED_AT.getTime() + hours * MS_PER_HOUR),
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("summarizeCohortTime", () => {
  test("counts time-up rows but keeps them out of the early-finish median", () => {
    const { timed } = summarizeCohortTime([
      buildTimedRow({ minutesUsed: 40, timeLimitMinutes: 90 }),
      buildTimedRow({ minutesUsed: 60, timeLimitMinutes: 90 }),
      buildTimedRow({ minutesUsed: 95, timeLimitMinutes: 90, isTimeUp: true }),
    ]);

    expect(timed).toEqual({
      collectedCount: 3,
      timeUpCount: 1,
      sharedLimitMinutes: 90,
      medianEarlyFinishMinutes: 50,
      medianEarlyFinishShare: 50 / 90,
    });
  });

  test("clamps a submission past the limit to the limit", () => {
    const { timed } = summarizeCohortTime([
      buildTimedRow({ minutesUsed: 120, timeLimitMinutes: 90 }),
    ]);

    expect(timed?.medianEarlyFinishMinutes).toBe(90);
    expect(timed?.medianEarlyFinishShare).toBe(1);
  });

  test("gives only the share of limit when limits are mixed", () => {
    const { timed } = summarizeCohortTime([
      buildTimedRow({ minutesUsed: 30, timeLimitMinutes: 60 }),
      buildTimedRow({ minutesUsed: 90, timeLimitMinutes: 120 }),
    ]);

    expect(timed?.sharedLimitMinutes).toBeNull();
    expect(timed?.medianEarlyFinishMinutes).toBeNull();
    expect(timed?.medianEarlyFinishShare).toBe(0.625);
  });

  test("takes the median take-home turnaround from accept to submit", () => {
    expect(
      summarizeCohortTime([buildTakeHomeRow(10), buildTakeHomeRow(30), buildTakeHomeRow(50)]),
    ).toEqual({ timed: null, medianTurnaroundMs: 30 * MS_PER_HOUR });
  });

  test("is empty for no rows", () => {
    expect(summarizeCohortTime([])).toEqual({ timed: null, medianTurnaroundMs: null });
  });
});
