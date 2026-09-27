import { describe, expect, test } from "vitest";
import {
  AssessmentStatus,
  AssessmentTimeWindowKind,
} from "@/lib/enums/assessments";
import { StatusTone } from "@/lib/enums/status";
import { describeDelivery } from "@/lib/helpers/assessments/describe-delivery";
import type {
  AssessmentSubmittedCommitView,
  AssessmentTimeWindow,
} from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ACCEPTED_AT = new Date("2026-09-15T10:00:00Z");
const DUE_AT = new Date("2026-09-22T10:00:00Z");

const SUBMITTED_COMMIT: AssessmentSubmittedCommitView = {
  sha: "abc1234def5678abc1234def5678abc1234def56",
  htmlUrl:
    "https://github.com/acme/backend-api/commit/abc1234def5678abc1234def5678abc1234def56",
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function buildWindow(
  kind: AssessmentTimeWindowKind,
  markerAt: Date,
): AssessmentTimeWindow {
  return {
    kind,
    startAt: ACCEPTED_AT,
    endAt: DUE_AT,
    markerAt,
    elapsedFraction: 0.5,
    isOverrun: markerAt > DUE_AT,
    pullRequestFractions: [],
    dayNumber: 3,
    dayCount: 7,
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("describeDelivery", () => {
  test("an early submission reads on time, naming the short commit", () => {
    expect(
      describeDelivery({
        status: AssessmentStatus.Submitted,
        timeWindow: buildWindow(
          AssessmentTimeWindowKind.Delivered,
          new Date("2026-09-21T20:00:00Z"),
        ),
        submittedCommit: SUBMITTED_COMMIT,
        isEmptySubmission: false,
      }),
    ).toEqual({
      headline: "Submitted at commit abc1234, 14 hours early.",
      pill: { tone: StatusTone.Green, label: "On time" },
    });
  });

  test("a late submission is flagged, and a missing commit is not named", () => {
    expect(
      describeDelivery({
        status: AssessmentStatus.Completed,
        timeWindow: buildWindow(
          AssessmentTimeWindowKind.Delivered,
          new Date("2026-09-24T10:00:00Z"),
        ),
        submittedCommit: null,
        isEmptySubmission: false,
      }),
    ).toEqual({
      headline: "Submitted, 2 days late.",
      pill: { tone: StatusTone.Amber, label: "Late" },
    });
  });

  test("a running window reads its day and what is left", () => {
    expect(
      describeDelivery({
        status: AssessmentStatus.InProgress,
        timeWindow: buildWindow(
          AssessmentTimeWindowKind.Working,
          new Date("2026-09-17T10:00:00Z"),
        ),
        submittedCommit: null,
        isEmptySubmission: false,
      }),
    ).toEqual({
      headline: "On day 3 of 7, due in 5 days.",
      pill: { tone: StatusTone.Green, label: "On track" },
    });
  });

  test("an overdue window is flagged", () => {
    expect(
      describeDelivery({
        status: AssessmentStatus.InProgress,
        timeWindow: buildWindow(
          AssessmentTimeWindowKind.Working,
          new Date("2026-09-22T13:00:00Z"),
        ),
        submittedCommit: null,
        isEmptySubmission: false,
      }),
    ).toEqual({
      headline: "Overdue by 3 hours, with nothing submitted.",
      pill: { tone: StatusTone.Red, label: "Overdue" },
    });
  });

  test("with no window, falls back on the status", () => {
    expect(
      describeDelivery({
        status: AssessmentStatus.Cancelled,
        timeWindow: null,
        submittedCommit: null,
        isEmptySubmission: false,
      }),
    ).toMatchObject({
      headline: "Nothing was delivered.",
      pill: { tone: StatusTone.Gray, label: "Nothing delivered" },
    });
    expect(
      describeDelivery({
        status: AssessmentStatus.Submitted,
        timeWindow: null,
        submittedCommit: SUBMITTED_COMMIT,
        isEmptySubmission: false,
      }),
    ).toMatchObject({
      headline: "Submitted at commit abc1234.",
    });
  });

  test("an empty submission says so instead of naming the baseline commit", () => {
    expect(
      describeDelivery({
        status: AssessmentStatus.Submitted,
        timeWindow: buildWindow(
          AssessmentTimeWindowKind.Delivered,
          new Date("2026-09-21T20:00:00Z"),
        ),
        submittedCommit: SUBMITTED_COMMIT,
        isEmptySubmission: true,
      }),
    ).toMatchObject({
      headline: "Submitted: no changes, 14 hours early.",
    });
    expect(
      describeDelivery({
        status: AssessmentStatus.Submitted,
        timeWindow: null,
        submittedCommit: SUBMITTED_COMMIT,
        isEmptySubmission: true,
      }),
    ).toMatchObject({
      headline: "Submitted: no changes.",
    });
  });

  test("a timed assessment waiting on Start reads as not started", () => {
    expect(
      describeDelivery({
        status: AssessmentStatus.Ready,
        timeWindow: null,
        submittedCommit: null,
        isEmptySubmission: false,
      }),
    ).toEqual({
      headline: "Ready, waiting for them to press Start.",
      pill: { tone: StatusTone.Gray, label: "Not started" },
    });
  });
});
