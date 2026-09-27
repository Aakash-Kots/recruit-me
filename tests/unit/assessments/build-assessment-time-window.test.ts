import { describe, expect, test } from "vitest";
import {
  AssessmentFormat,
  AssessmentStatus,
  AssessmentTimeWindowKind,
} from "@/lib/enums/assessments";
import { buildAssessmentTimeWindow } from "@/lib/helpers/assessments/build-assessment-time-window";
import type { BuildAssessmentTimeWindowInput } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type WindowAssessment = BuildAssessmentTimeWindowInput["assessment"];

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const INVITED_AT = new Date("2026-09-20T10:00:00Z");
const ACCEPTED_AT = new Date("2026-09-23T10:20:00Z");
// Snapped up to the hour, as a real due date is: seven days and forty minutes on.
const DUE_AT = new Date("2026-09-30T11:00:00Z");

const IN_PROGRESS: WindowAssessment = {
  status: AssessmentStatus.InProgress,
  format: AssessmentFormat.TakeHome,
  milestones: {
    invitedAt: INVITED_AT,
    acceptedAt: ACCEPTED_AT,
    startedAt: new Date("2026-09-23T12:00:00Z"),
    submittedAt: null,
    completedAt: null,
    closedAt: null,
  },
  dueAt: DUE_AT,
  invitationExpiresAt: new Date("2026-09-27T10:00:00Z"),
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildAssessmentTimeWindow", () => {
  test("runs a working window from acceptance to the due date, marked at now", () => {
    const now = new Date("2026-09-24T12:00:00Z");
    const window = buildAssessmentTimeWindow({
      assessment: IN_PROGRESS,
      pullRequestOpenedAts: [],
      now,
    });

    expect(window).toMatchObject({
      kind: AssessmentTimeWindowKind.Working,
      startAt: ACCEPTED_AT,
      endAt: DUE_AT,
      markerAt: now,
      isOverrun: false,
      dayNumber: 2,
      dayCount: 7,
    });
    expect(window?.elapsedFraction).toBeCloseTo(0.152, 3);
  });

  test("fills and flags an overdue window without passing the last day", () => {
    const now = new Date("2026-10-02T11:00:00Z");
    const window = buildAssessmentTimeWindow({
      assessment: IN_PROGRESS,
      pullRequestOpenedAts: [],
      now,
    });

    expect(window).toMatchObject({
      elapsedFraction: 1,
      isOverrun: true,
      dayNumber: 7,
    });
  });

  test("places pull requests along the window in order, clamped to its ends", () => {
    const window = buildAssessmentTimeWindow({
      assessment: IN_PROGRESS,
      pullRequestOpenedAts: [
        DUE_AT,
        new Date("2026-10-05T00:00:00Z"),
        ACCEPTED_AT,
      ],
      now: new Date("2026-10-06T00:00:00Z"),
    });

    expect(window?.pullRequestFractions).toEqual([0, 1, 1]);
  });

  test("freezes a submitted window at the submission", () => {
    const submittedAt = new Date("2026-09-26T10:20:00Z");
    const window = buildAssessmentTimeWindow({
      assessment: {
        ...IN_PROGRESS,
        status: AssessmentStatus.Submitted,
        milestones: { ...IN_PROGRESS.milestones, submittedAt },
      },
      pullRequestOpenedAts: [],
      now: new Date("2026-10-10T00:00:00Z"),
    });

    expect(window).toMatchObject({
      kind: AssessmentTimeWindowKind.Delivered,
      markerAt: submittedAt,
      isOverrun: false,
      dayNumber: 4,
    });
  });

  test("counts an invitation down to its expiry and never draws pull requests on it", () => {
    const window = buildAssessmentTimeWindow({
      assessment: {
        status: AssessmentStatus.Invited,
        format: AssessmentFormat.TakeHome,
        milestones: {
          ...IN_PROGRESS.milestones,
          acceptedAt: null,
          startedAt: null,
        },
        dueAt: null,
        invitationExpiresAt: new Date("2026-09-24T10:00:00Z"),
      },
      pullRequestOpenedAts: [new Date("2026-09-21T10:00:00Z")],
      now: new Date("2026-09-22T10:00:00Z"),
    });

    expect(window).toMatchObject({
      kind: AssessmentTimeWindowKind.Invitation,
      startAt: INVITED_AT,
      elapsedFraction: 0.5,
      pullRequestFractions: [],
      dayCount: 4,
    });
  });

  test("has no window without a deadline, or once the assessment is closed", () => {
    const now = new Date("2026-09-24T12:00:00Z");

    expect(
      buildAssessmentTimeWindow({
        assessment: { ...IN_PROGRESS, dueAt: null },
        pullRequestOpenedAts: [],
        now,
      }),
    ).toBeNull();
    expect(
      buildAssessmentTimeWindow({
        assessment: { ...IN_PROGRESS, status: AssessmentStatus.Cancelled },
        pullRequestOpenedAts: [],
        now,
      }),
    ).toBeNull();
  });
});

describe("buildAssessmentTimeWindow for a timed assessment", () => {
  const startedAt = new Date("2026-09-23T14:00:00Z");
  const timedDueAt = new Date("2026-09-23T15:30:00Z");
  const timed: WindowAssessment = {
    ...IN_PROGRESS,
    format: AssessmentFormat.Timed,
    milestones: { ...IN_PROGRESS.milestones, startedAt },
    dueAt: timedDueAt,
  };

  test("runs from Start rather than acceptance, and says it is timed", () => {
    expect(
      buildAssessmentTimeWindow({
        assessment: timed,
        pullRequestOpenedAts: [],
        now: new Date("2026-09-23T14:45:00Z"),
      }),
    ).toMatchObject({
      kind: AssessmentTimeWindowKind.Working,
      format: AssessmentFormat.Timed,
      startAt: startedAt,
      endAt: timedDueAt,
      elapsedFraction: 0.5,
      dayNumber: 1,
      dayCount: 1,
    });
  });

  test("has no window before Start is stamped", () => {
    expect(
      buildAssessmentTimeWindow({
        assessment: {
          ...timed,
          milestones: { ...timed.milestones, startedAt: null },
        },
        pullRequestOpenedAts: [],
        now: new Date("2026-09-23T14:45:00Z"),
      }),
    ).toBeNull();
  });
});
