import { describe, expect, test } from "vitest";
import {
  AssessmentStatus,
  AssessmentTimeWindowKind,
  PullRequestCiVerdict,
  PullRequestState,
} from "@/lib/enums/assessments";
import { StatusTone } from "@/lib/enums/status";
import { describeDelivery } from "@/lib/helpers/assessments/describe-delivery";
import type {
  AssessmentPullRequestView,
  AssessmentTimeWindow,
} from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ACCEPTED_AT = new Date("2026-09-15T10:00:00Z");
const DUE_AT = new Date("2026-09-22T10:00:00Z");

const SUBMITTED_PULL_REQUEST: AssessmentPullRequestView = {
  number: 12,
  title: "Add rate-limited ingest endpoint",
  htmlUrl: "https://github.com/acme/backend-api/pull/12",
  state: PullRequestState.Open,
  isDraft: false,
  additions: 412,
  deletions: 88,
  changedFileCount: 9,
  commitCount: 11,
  reviewCount: 0,
  changesRequestedCount: 0,
  ciVerdict: PullRequestCiVerdict.Passing,
  checkRuns: [],
  openedAt: new Date("2026-09-20T09:00:00Z"),
  mergedAt: null,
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
  test("an early submission reads on time, naming the PR and its checks", () => {
    expect(
      describeDelivery({
        status: AssessmentStatus.Submitted,
        timeWindow: buildWindow(
          AssessmentTimeWindowKind.Delivered,
          new Date("2026-09-21T20:00:00Z"),
        ),
        submittedPullRequest: SUBMITTED_PULL_REQUEST,
      }),
    ).toEqual({
      headline: "Submitted PR #12 with passing checks, 14 hours early.",
      pill: { tone: StatusTone.Green, label: "On time" },
    });
  });

  test("a late submission is flagged, and an unsynced PR is not named", () => {
    expect(
      describeDelivery({
        status: AssessmentStatus.Completed,
        timeWindow: buildWindow(
          AssessmentTimeWindowKind.Delivered,
          new Date("2026-09-24T10:00:00Z"),
        ),
        submittedPullRequest: null,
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
        submittedPullRequest: null,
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
        submittedPullRequest: null,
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
        submittedPullRequest: null,
      }),
    ).toMatchObject({
      headline: "Nothing was delivered.",
      pill: { tone: StatusTone.Gray, label: "Nothing delivered" },
    });
    expect(
      describeDelivery({
        status: AssessmentStatus.Submitted,
        timeWindow: null,
        submittedPullRequest: SUBMITTED_PULL_REQUEST,
      }),
    ).toMatchObject({
      headline: "Submitted PR #12 with passing checks.",
    });
  });
});
