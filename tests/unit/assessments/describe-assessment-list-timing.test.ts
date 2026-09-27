import { describe, expect, test } from "vitest";
import {
  AssessmentCollectionReason,
  AssessmentFormat,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import { describeAssessmentListTiming } from "@/lib/helpers/assessments/describe-assessment-list-timing";
import type { DescribeAssessmentListTimingInput } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const STARTED_AT = new Date("2026-09-22T21:02:00.000Z");
const DUE_AT = new Date("2026-09-22T22:32:00.000Z");

const TIMED_RUNNING: DescribeAssessmentListTimingInput["assessment"] = {
  status: AssessmentStatus.InProgress,
  format: AssessmentFormat.Timed,
  dueAt: DUE_AT,
  collectionReason: null,
  displayTimeZone: "America/Los_Angeles",
  milestones: {
    invitedAt: new Date("2026-09-22T09:00:00.000Z"),
    acceptedAt: new Date("2026-09-22T10:00:00.000Z"),
    startedAt: STARTED_AT,
    submittedAt: null,
    completedAt: null,
    closedAt: null,
  },
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("describeAssessmentListTiming", () => {
  test("before mount it shows only when the clock started", () => {
    expect(
      describeAssessmentListTiming({ assessment: TIMED_RUNNING, now: null }),
    ).toBe("Started 2:02 PM PDT");
  });

  test("a running row adds how long is left", () => {
    expect(
      describeAssessmentListTiming({
        assessment: TIMED_RUNNING,
        now: new Date("2026-09-22T21:54:00.000Z"),
      }),
    ).toBe("Started 2:02 PM PDT · 38 minutes left");
  });

  test("past the deadline it reads as collecting", () => {
    expect(
      describeAssessmentListTiming({ assessment: TIMED_RUNNING, now: DUE_AT }),
    ).toBe("Started 2:02 PM PDT · time up, collecting");
  });

  test("a time-up collection says so", () => {
    expect(
      describeAssessmentListTiming({
        assessment: {
          ...TIMED_RUNNING,
          status: AssessmentStatus.Submitted,
          collectionReason: AssessmentCollectionReason.TimeExpired,
          milestones: {
            ...TIMED_RUNNING.milestones,
            submittedAt: new Date("2026-09-22T22:34:00.000Z"),
          },
        },
        now: null,
      }),
    ).toBe("Collected at time-up");
  });

  test("an early submit reads how much time was left", () => {
    expect(
      describeAssessmentListTiming({
        assessment: {
          ...TIMED_RUNNING,
          status: AssessmentStatus.Completed,
          collectionReason: AssessmentCollectionReason.Submitted,
          milestones: {
            ...TIMED_RUNNING.milestones,
            submittedAt: new Date("2026-09-22T22:20:00.000Z"),
          },
        },
        now: null,
      }),
    ).toBe("Submitted with 12 minutes left");
  });

  test("a submit inside the grace reads as at time-up", () => {
    expect(
      describeAssessmentListTiming({
        assessment: {
          ...TIMED_RUNNING,
          status: AssessmentStatus.Submitted,
          collectionReason: AssessmentCollectionReason.Submitted,
          milestones: {
            ...TIMED_RUNNING.milestones,
            submittedAt: new Date("2026-09-22T22:33:00.000Z"),
          },
        },
        now: null,
      }),
    ).toBe("Submitted at time-up");
  });

  test("a take-home or an unstarted timed row keeps its own deadline line", () => {
    expect(
      describeAssessmentListTiming({
        assessment: { ...TIMED_RUNNING, format: AssessmentFormat.TakeHome },
        now: null,
      }),
    ).toBeNull();
    expect(
      describeAssessmentListTiming({
        assessment: { ...TIMED_RUNNING, status: AssessmentStatus.Ready },
        now: null,
      }),
    ).toBeNull();
  });
});
