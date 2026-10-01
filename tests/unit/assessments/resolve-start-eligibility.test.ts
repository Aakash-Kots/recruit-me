import { describe, expect, test } from "vitest";
import {
  AssessmentKind,
  AssessmentRepositoryStatus,
  AssessmentStartEligibility,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import { resolveStartEligibility } from "@/lib/helpers/assessments/resolve-start-eligibility";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const START_BY = new Date("2026-10-02T09:00:00.000Z");
const BEFORE_START_BY = new Date(START_BY.getTime() - 1);

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("resolveStartEligibility", () => {
  test("a ready row with an accepted invite inside its window is eligible", () => {
    expect(
      resolveStartEligibility({
        kind: AssessmentKind.Code,
        status: AssessmentStatus.Ready,
        startBy: START_BY,
        repositoryStatus: AssessmentRepositoryStatus.CollaboratorAccepted,
        isRecordingRequired: false,
        isRecordingLive: false,
        now: BEFORE_START_BY,
      }),
    ).toBe(AssessmentStartEligibility.Eligible);
  });

  test.each([
    AssessmentStatus.Accepted,
    AssessmentStatus.InProgress,
    AssessmentStatus.Cancelled,
  ])("a %s row is not ready", (status) => {
    expect(
      resolveStartEligibility({
        kind: AssessmentKind.Code,
        status,
        startBy: START_BY,
        repositoryStatus: AssessmentRepositoryStatus.CollaboratorAccepted,
        isRecordingRequired: false,
        isRecordingLive: false,
        now: BEFORE_START_BY,
      }),
    ).toBe(AssessmentStartEligibility.NotReady);
  });

  test("the window is closed exactly at startBy", () => {
    expect(
      resolveStartEligibility({
        kind: AssessmentKind.Code,
        status: AssessmentStatus.Ready,
        startBy: START_BY,
        repositoryStatus: AssessmentRepositoryStatus.CollaboratorAccepted,
        isRecordingRequired: false,
        isRecordingLive: false,
        now: START_BY,
      }),
    ).toBe(AssessmentStartEligibility.StartWindowClosed);
  });

  test("a closed window wins over a pending invite", () => {
    expect(
      resolveStartEligibility({
        kind: AssessmentKind.Code,
        status: AssessmentStatus.Ready,
        startBy: START_BY,
        repositoryStatus: AssessmentRepositoryStatus.Provisioned,
        isRecordingRequired: false,
        isRecordingLive: false,
        now: START_BY,
      }),
    ).toBe(AssessmentStartEligibility.StartWindowClosed);
  });

  test.each([AssessmentRepositoryStatus.Provisioned, null])(
    "a %s repository is still awaiting the GitHub invite",
    (repositoryStatus) => {
      expect(
        resolveStartEligibility({
          kind: AssessmentKind.Code,
          status: AssessmentStatus.Ready,
          startBy: START_BY,
          repositoryStatus,
          isRecordingRequired: false,
          isRecordingLive: false,
          now: BEFORE_START_BY,
        }),
      ).toBe(AssessmentStartEligibility.AwaitingGithubInvite);
    },
  );

  test("a row with no startBy never closes", () => {
    expect(
      resolveStartEligibility({
        kind: AssessmentKind.Code,
        status: AssessmentStatus.Ready,
        startBy: null,
        repositoryStatus: AssessmentRepositoryStatus.CollaboratorAccepted,
        isRecordingRequired: false,
        isRecordingLive: false,
        now: new Date("2030-01-01T00:00:00.000Z"),
      }),
    ).toBe(AssessmentStartEligibility.Eligible);
  });

  test("a recording row with no live take is not startable", () => {
    expect(
      resolveStartEligibility({
        kind: AssessmentKind.Code,
        status: AssessmentStatus.Ready,
        startBy: START_BY,
        repositoryStatus: AssessmentRepositoryStatus.CollaboratorAccepted,
        isRecordingRequired: true,
        isRecordingLive: false,
        now: BEFORE_START_BY,
      }),
    ).toBe(AssessmentStartEligibility.RecordingNotLive);
  });

  test("a recording row with a live take is eligible", () => {
    expect(
      resolveStartEligibility({
        kind: AssessmentKind.Code,
        status: AssessmentStatus.Ready,
        startBy: START_BY,
        repositoryStatus: AssessmentRepositoryStatus.CollaboratorAccepted,
        isRecordingRequired: true,
        isRecordingLive: true,
        now: BEFORE_START_BY,
      }),
    ).toBe(AssessmentStartEligibility.Eligible);
  });

  test.each([
    {
      name: "a not-ready row",
      status: AssessmentStatus.InProgress,
      repositoryStatus: AssessmentRepositoryStatus.CollaboratorAccepted,
      now: BEFORE_START_BY,
      expected: AssessmentStartEligibility.NotReady,
    },
    {
      name: "a closed window",
      status: AssessmentStatus.Ready,
      repositoryStatus: AssessmentRepositoryStatus.CollaboratorAccepted,
      now: START_BY,
      expected: AssessmentStartEligibility.StartWindowClosed,
    },
    {
      name: "a pending invite",
      status: AssessmentStatus.Ready,
      repositoryStatus: AssessmentRepositoryStatus.Provisioned,
      now: BEFORE_START_BY,
      expected: AssessmentStartEligibility.AwaitingGithubInvite,
    },
  ])("$name wins over a recording that is not live", ({ status, repositoryStatus, now, expected }) => {
    expect(
      resolveStartEligibility({
        kind: AssessmentKind.Code,
        status,
        startBy: START_BY,
        repositoryStatus,
        isRecordingRequired: true,
        isRecordingLive: false,
        now,
      }),
    ).toBe(expected);
  });

  test("a job simulation needs no repository to start", () => {
    expect(
      resolveStartEligibility({
        kind: AssessmentKind.Simulation,
        status: AssessmentStatus.Ready,
        startBy: START_BY,
        repositoryStatus: null,
        isRecordingRequired: false,
        isRecordingLive: false,
        now: BEFORE_START_BY,
      }),
    ).toBe(AssessmentStartEligibility.Eligible);
  });
});
