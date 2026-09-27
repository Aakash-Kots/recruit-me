import { describe, expect, test } from "vitest";
import {
  AssessmentCollectionReason,
  AssessmentFormat,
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
const TIMED_STARTED_AT = new Date("2026-09-22T14:00:00Z");
const TIMED_DUE_AT = new Date("2026-09-22T15:30:00Z");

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
    format: AssessmentFormat.TakeHome,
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

function buildTimedWindow(
  kind: AssessmentTimeWindowKind,
  markerAt: Date,
): AssessmentTimeWindow {
  return {
    kind,
    format: AssessmentFormat.Timed,
    startAt: TIMED_STARTED_AT,
    endAt: TIMED_DUE_AT,
    markerAt,
    elapsedFraction: 0.5,
    isOverrun: markerAt > TIMED_DUE_AT,
    pullRequestFractions: [],
    dayNumber: 1,
    dayCount: 1,
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("describeDelivery", () => {
  test("an early submission reads on time, naming the short commit", () => {
    expect(
      describeDelivery({
        format: AssessmentFormat.TakeHome,
        collectionReason: null,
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
        format: AssessmentFormat.TakeHome,
        collectionReason: null,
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
        format: AssessmentFormat.TakeHome,
        collectionReason: null,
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
        format: AssessmentFormat.TakeHome,
        collectionReason: null,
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
        format: AssessmentFormat.TakeHome,
        collectionReason: null,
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
        format: AssessmentFormat.TakeHome,
        collectionReason: null,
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
        format: AssessmentFormat.TakeHome,
        collectionReason: null,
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
        format: AssessmentFormat.TakeHome,
        collectionReason: null,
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
        format: AssessmentFormat.Timed,
        collectionReason: null,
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

describe("describeDelivery for a timed assessment", () => {
  test("a running clock reads how long since Start and how long is left", () => {
    expect(
      describeDelivery({
        format: AssessmentFormat.Timed,
        collectionReason: null,
        status: AssessmentStatus.InProgress,
        timeWindow: buildTimedWindow(
          AssessmentTimeWindowKind.Working,
          new Date("2026-09-22T14:52:00Z"),
        ),
        submittedCommit: null,
        isEmptySubmission: false,
      }),
    ).toEqual({
      headline: "Started 52 minutes ago; 38 minutes left.",
      pill: { tone: StatusTone.Green, label: "On the clock" },
    });
  });

  test("inside the grace it reads as collecting, never overdue", () => {
    expect(
      describeDelivery({
        format: AssessmentFormat.Timed,
        collectionReason: null,
        status: AssessmentStatus.InProgress,
        timeWindow: buildTimedWindow(
          AssessmentTimeWindowKind.Working,
          new Date("2026-09-22T15:31:00Z"),
        ),
        submittedCommit: null,
        isEmptySubmission: false,
      }),
    ).toEqual({
      headline: "Time is up; collecting their work.",
      pill: { tone: StatusTone.Gray, label: "Collecting" },
    });
  });

  test("a time-up collection two minutes past the deadline never reads late", () => {
    expect(
      describeDelivery({
        format: AssessmentFormat.Timed,
        collectionReason: AssessmentCollectionReason.TimeExpired,
        status: AssessmentStatus.Submitted,
        timeWindow: buildTimedWindow(
          AssessmentTimeWindowKind.Delivered,
          new Date("2026-09-22T15:32:00Z"),
        ),
        submittedCommit: SUBMITTED_COMMIT,
        isEmptySubmission: false,
      }),
    ).toEqual({
      headline: "Submitted at commit abc1234, collected at time-up.",
      pill: { tone: StatusTone.Gray, label: "Collected at time-up" },
    });
  });

  test("an empty time-up collection leads with no changes", () => {
    expect(
      describeDelivery({
        format: AssessmentFormat.Timed,
        collectionReason: AssessmentCollectionReason.TimeExpired,
        status: AssessmentStatus.Submitted,
        timeWindow: buildTimedWindow(
          AssessmentTimeWindowKind.Delivered,
          new Date("2026-09-22T15:32:00Z"),
        ),
        submittedCommit: SUBMITTED_COMMIT,
        isEmptySubmission: true,
      }).headline,
    ).toBe("Submitted: no changes, collected at time-up.");
  });

  test("an early submit reads how long before time-up it came", () => {
    expect(
      describeDelivery({
        format: AssessmentFormat.Timed,
        collectionReason: AssessmentCollectionReason.Submitted,
        status: AssessmentStatus.Submitted,
        timeWindow: buildTimedWindow(
          AssessmentTimeWindowKind.Delivered,
          new Date("2026-09-22T15:18:00Z"),
        ),
        submittedCommit: SUBMITTED_COMMIT,
        isEmptySubmission: false,
      }),
    ).toEqual({
      headline: "Submitted at commit abc1234, 12 minutes before time-up.",
      pill: { tone: StatusTone.Green, label: "On time" },
    });
  });

  test("a submit the server received inside the grace reads at time-up, on time", () => {
    expect(
      describeDelivery({
        format: AssessmentFormat.Timed,
        collectionReason: AssessmentCollectionReason.Submitted,
        status: AssessmentStatus.Submitted,
        timeWindow: buildTimedWindow(
          AssessmentTimeWindowKind.Delivered,
          new Date("2026-09-22T15:31:00Z"),
        ),
        submittedCommit: SUBMITTED_COMMIT,
        isEmptySubmission: false,
      }),
    ).toEqual({
      headline: "Submitted at commit abc1234, at time-up.",
      pill: { tone: StatusTone.Green, label: "On time" },
    });
  });

  test("an accepted row still being set up reads as not started", () => {
    expect(
      describeDelivery({
        format: AssessmentFormat.Timed,
        collectionReason: null,
        status: AssessmentStatus.Accepted,
        timeWindow: null,
        submittedCommit: null,
        isEmptySubmission: false,
      }).pill,
    ).toEqual({ tone: StatusTone.Gray, label: "Not started" });
  });
});
