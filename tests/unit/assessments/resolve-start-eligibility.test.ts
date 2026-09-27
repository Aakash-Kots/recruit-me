import { describe, expect, test } from "vitest";
import {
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
        status: AssessmentStatus.Ready,
        startBy: START_BY,
        repositoryStatus: AssessmentRepositoryStatus.CollaboratorAccepted,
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
        status,
        startBy: START_BY,
        repositoryStatus: AssessmentRepositoryStatus.CollaboratorAccepted,
        now: BEFORE_START_BY,
      }),
    ).toBe(AssessmentStartEligibility.NotReady);
  });

  test("the window is closed exactly at startBy", () => {
    expect(
      resolveStartEligibility({
        status: AssessmentStatus.Ready,
        startBy: START_BY,
        repositoryStatus: AssessmentRepositoryStatus.CollaboratorAccepted,
        now: START_BY,
      }),
    ).toBe(AssessmentStartEligibility.StartWindowClosed);
  });

  test("a closed window wins over a pending invite", () => {
    expect(
      resolveStartEligibility({
        status: AssessmentStatus.Ready,
        startBy: START_BY,
        repositoryStatus: AssessmentRepositoryStatus.Provisioned,
        now: START_BY,
      }),
    ).toBe(AssessmentStartEligibility.StartWindowClosed);
  });

  test.each([AssessmentRepositoryStatus.Provisioned, null])(
    "a %s repository is still awaiting the GitHub invite",
    (repositoryStatus) => {
      expect(
        resolveStartEligibility({
          status: AssessmentStatus.Ready,
          startBy: START_BY,
          repositoryStatus,
          now: BEFORE_START_BY,
        }),
      ).toBe(AssessmentStartEligibility.AwaitingGithubInvite);
    },
  );

  test("a row with no startBy never closes", () => {
    expect(
      resolveStartEligibility({
        status: AssessmentStatus.Ready,
        startBy: null,
        repositoryStatus: AssessmentRepositoryStatus.CollaboratorAccepted,
        now: new Date("2030-01-01T00:00:00.000Z"),
      }),
    ).toBe(AssessmentStartEligibility.Eligible);
  });
});
